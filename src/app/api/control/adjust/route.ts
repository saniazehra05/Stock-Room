import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AdjustmentReason } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";
import { createStockAdjustmentTransaction } from "@/services/stock-service";

export async function GET(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "adjust:create" });
    const siteId =
      req.nextUrl.searchParams.get("siteId") ||
      user.activeSiteId ||
      user.assignedSites[0]?.id;

    const [balances, adjustments] = await Promise.all([
      siteId
        ? prisma.stockBalance.findMany({
            where: { siteId },
            include: {
              batch: { include: { medicine: true } },
            },
            orderBy: { batch: { medicine: { name: "asc" } } },
          })
        : Promise.resolve([]),
      prisma.stockAdjustment.findMany({
        where: siteId ? { siteId } : undefined,
        include: {
          site: true,
          medicine: true,
          batch: true,
          requestedBy: { select: { fullName: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);

    return NextResponse.json({
      siteId,
      balances: balances.map((b) => ({
        batchId: b.batchId,
        batchNumber: b.batch.batchNumber,
        medicineId: b.batch.medicineId,
        medicineName: b.batch.medicine.name,
        expiryDate: b.batch.expiryDate,
        quantity: b.quantity,
      })),
      adjustments,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const createAdjustmentSchema = z.object({
  siteId: z.string().optional(),
  medicineId: z.string().min(1),
  batchId: z.string().min(1),
  quantityChange: z.number().int().refine((n) => n !== 0, "Change cannot be zero."),
  reason: z.nativeEnum(AdjustmentReason),
  note: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "adjust:create" });
    const body = createAdjustmentSchema.parse(await req.json());
    const siteId = body.siteId || user.activeSiteId || user.assignedSites[0]?.id;

    if (!siteId) {
      return NextResponse.json(
        { error: { code: "SITE_REQUIRED", message: "Site is required." } },
        { status: 400 }
      );
    }

    const adjustment = await createStockAdjustmentTransaction({
      userId: user.userId,
      siteId,
      medicineId: body.medicineId,
      batchId: body.batchId,
      quantityChange: body.quantityChange,
      reason: body.reason,
      note: body.note,
      idempotencyKey: body.idempotencyKey,
    });

    return NextResponse.json({ adjustment }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
