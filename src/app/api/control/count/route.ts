import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { StockCountItemStatus, StockCountStatus } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateNextNumber, writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function GET(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "count:submit" });
    const siteId =
      req.nextUrl.searchParams.get("siteId") ||
      user.activeSiteId ||
      user.assignedSites[0]?.id;
    const requestedRackId = req.nextUrl.searchParams.get("rackId");

    if (!siteId) {
      return NextResponse.json({ racks: [], rack: null, items: [] });
    }

    const racks = await prisma.rack.findMany({
      where: { siteId, active: true },
      orderBy: { code: "asc" },
    });

    const selectedRack =
      racks.find((r) => r.id === requestedRackId) ||
      racks.find((r) => r.code === "R2") ||
      racks[0] ||
      null;

    if (!selectedRack) {
      return NextResponse.json({ racks, rack: null, items: [] });
    }

    // Check if there is an existing DRAFT or RECOUNT_REQUESTED count for this rack
    const existingDraft = await prisma.stockCount.findFirst({
      where: {
        siteId,
        rackId: selectedRack.id,
        status: { in: [StockCountStatus.DRAFT, StockCountStatus.RECOUNT_REQUESTED] },
      },
      include: {
        items: {
          include: { medicine: true, batch: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const balances = await prisma.stockBalance.findMany({
      where: {
        siteId,
        rackId: selectedRack.id,
        quantity: { gt: 0 },
      },
      include: {
        batch: { include: { medicine: true } },
      },
      orderBy: { batch: { expiryDate: "asc" } },
    });

    // CRITICAL: NEVER include expectedQty or StockBalance.quantity in the blind count payload!
    const items = balances.map((b) => {
      const draftItem = existingDraft?.items.find(
        (di) => di.batchId === b.batchId && di.medicineId === b.batch.medicineId
      );
      return {
        medicineId: b.batch.medicineId,
        medicineName: b.batch.medicine.name,
        batchId: b.batchId,
        batchNumber: b.batch.batchNumber,
        expiryDate: b.batch.expiryDate,
        countedQty: draftItem?.countedQty ?? null,
      };
    });

    return NextResponse.json({
      siteId,
      racks,
      rack: selectedRack,
      draftCountId: existingDraft?.id ?? null,
      items,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const submitCountSchema = z.object({
  siteId: z.string().optional(),
  rackId: z.string().min(1),
  mode: z.enum(["DRAFT", "SUBMIT"]),
  items: z
    .array(
      z.object({
        medicineId: z.string().min(1),
        batchId: z.string().min(1),
        countedQty: z.number().int().nonnegative().nullable(),
      })
    )
    .min(1),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "count:submit" });
    const body = submitCountSchema.parse(await req.json());
    const siteId = body.siteId || user.activeSiteId || user.assignedSites[0]?.id;

    if (!siteId) {
      return NextResponse.json(
        { error: { code: "SITE_REQUIRED", message: "Site is required." } },
        { status: 400 }
      );
    }

    if (body.mode === "SUBMIT") {
      const hasBlank = body.items.some((i) => i.countedQty === null);
      if (hasBlank) {
        return NextResponse.json(
          {
            error: {
              code: "INCOMPLETE_COUNT",
              message: "Enter counted quantities for all lines before submitting for approval.",
            },
          },
          { status: 400 }
        );
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      // Close out any existing draft on this rack
      await tx.stockCount.deleteMany({
        where: {
          siteId,
          rackId: body.rackId,
          status: StockCountStatus.DRAFT,
        },
      });

      const countNumber = await generateNextNumber("CNT", () =>
        tx.stockCount.count().then((c) => c + 14)
      );

      // Capture expectedQty server-side ONLY on submission; stock NEVER changes here
      const balances = await tx.stockBalance.findMany({
        where: {
          siteId,
          batchId: { in: body.items.map((i) => i.batchId) },
        },
      });

      const created = await tx.stockCount.create({
        data: {
          countNumber,
          siteId,
          rackId: body.rackId,
          status:
            body.mode === "SUBMIT"
              ? StockCountStatus.PENDING_APPROVAL
              : StockCountStatus.DRAFT,
          countedById: user.userId,
          submittedAt: body.mode === "SUBMIT" ? new Date() : null,
          items: {
            create: body.items.map((i) => {
              const bal = balances.find((b) => b.batchId === i.batchId);
              const expectedQty = body.mode === "SUBMIT" ? (bal?.quantity ?? 0) : null;
              const difference =
                body.mode === "SUBMIT" && i.countedQty !== null && expectedQty !== null
                  ? i.countedQty - expectedQty
                  : null;
              return {
                medicineId: i.medicineId,
                batchId: i.batchId,
                expectedQty,
                countedQty: i.countedQty,
                difference,
                status: StockCountItemStatus.PENDING,
              };
            }),
          },
        },
      });

      await writeAuditLog(tx, {
        userId: user.userId,
        siteId,
        action: body.mode === "SUBMIT" ? "SUBMIT_BLIND_COUNT" : "SAVE_BLIND_COUNT_DRAFT",
        entityType: "StockCount",
        entityId: created.id,
        details: { countNumber, rackId: body.rackId, linesCount: body.items.length },
      });

      return created;
    });

    return NextResponse.json({
      countId: result.id,
      countNumber: result.countNumber,
      status: result.status,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
