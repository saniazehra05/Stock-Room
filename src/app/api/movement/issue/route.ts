import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";
import { allocateFefoBatches } from "@/lib/business-rules";
import { issueMedicineTransaction } from "@/services/stock-service";

export async function GET(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "issue:standard" });
    const siteId =
      req.nextUrl.searchParams.get("siteId") ||
      user.activeSiteId ||
      user.assignedSites[0]?.id;

    const medicineId = req.nextUrl.searchParams.get("medicineId");
    const qtyParam = Number(req.nextUrl.searchParams.get("quantity") || 1);

    const medicines = await prisma.medicine.findMany({
      where: { active: true },
      select: {
        id: true,
        name: true,
        genericName: true,
        unitLabel: true,
        schedule: true,
        packSizes: { select: { barcode: true, packName: true } },
      },
      orderBy: { name: "asc" },
    });

    if (!medicineId || !siteId) {
      return NextResponse.json({ medicines, batches: [], allocations: [] });
    }

    const medicine = await prisma.medicine.findUnique({ where: { id: medicineId } });
    if (!medicine) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Medicine not found." } },
        { status: 404 }
      );
    }

    const balances = await prisma.stockBalance.findMany({
      where: {
        siteId,
        batch: { medicineId },
        quantity: { gt: 0 },
      },
      include: { batch: true, rack: true },
      orderBy: { batch: { expiryDate: "asc" } },
    });

    const fefo = allocateFefoBatches(
      balances.map((b) => ({
        batchId: b.batchId,
        batchNumber: b.batch.batchNumber,
        expiryDate: b.batch.expiryDate,
        rackCode: b.rack?.code ?? null,
        availableQty: b.quantity,
        returnBlocked: b.batch.returnBlocked,
      })),
      qtyParam
    );

    return NextResponse.json({
      medicines,
      medicine,
      batches: balances.map((b) => ({
        batchId: b.batchId,
        batchNumber: b.batch.batchNumber,
        expiryDate: b.batch.expiryDate,
        rackCode: b.rack?.code ?? "—",
        availableQty: b.quantity,
        returnBlocked: b.batch.returnBlocked,
        version: b.version,
      })),
      allocations: fefo.allocations,
      shortfall: fefo.shortfall,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const issueSchema = z.object({
  siteId: z.string().optional(),
  medicineId: z.string().min(1),
  quantity: z.number().int().positive(),
  selectedLines: z
    .array(
      z.object({
        batchId: z.string().min(1),
        quantity: z.number().int().positive(),
        expectedVersion: z.number().int().optional(),
      })
    )
    .optional(),
  overrideReason: z.string().optional(),
  prescription: z
    .object({
      doctorName: z.string(),
      registrationNumber: z.string(),
      prescriptionDate: z.string(),
    })
    .optional(),
  idempotencyKey: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "issue:standard" });
    const body = issueSchema.parse(await req.json());
    const siteId = body.siteId || user.activeSiteId || user.assignedSites[0]?.id;

    if (!siteId) {
      return NextResponse.json(
        { error: { code: "SITE_REQUIRED", message: "Active site is required." } },
        { status: 400 }
      );
    }

    const result = await issueMedicineTransaction({
      userId: user.userId,
      userRole: user.role,
      siteId,
      medicineId: body.medicineId,
      quantity: body.quantity,
      selectedLines: body.selectedLines,
      overrideReason: body.overrideReason,
      prescription: body.prescription,
      idempotencyKey: body.idempotencyKey,
    });

    return NextResponse.json({ result });
  } catch (err) {
    return handleApiError(err);
  }
}
