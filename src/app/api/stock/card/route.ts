import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";
import { reverseMovementTransaction } from "@/services/stock-service";

export async function GET(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "stock:card:view" });
    const medicineId = req.nextUrl.searchParams.get("medicineId");
    const requestedSiteId = req.nextUrl.searchParams.get("siteId");
    const siteId = requestedSiteId || user.activeSiteId || user.assignedSites[0]?.id;

    if (!medicineId || !siteId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Medicine and site are required." } },
        { status: 400 }
      );
    }

    const [medicine, site, movements] = await Promise.all([
      prisma.medicine.findUnique({ where: { id: medicineId } }),
      prisma.site.findUnique({ where: { id: siteId } }),
      prisma.stockMovement.findMany({
        where: { medicineId, siteId },
        include: {
          batch: true,
          createdBy: { select: { fullName: true, role: { select: { name: true } } } },
          reversalOf: { select: { id: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    if (!medicine || !site) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "We could not find that record." } },
        { status: 404 }
      );
    }

    return NextResponse.json({
      medicine,
      site,
      movements: movements.map((m) => ({
        id: m.id,
        createdAt: m.createdAt,
        movementType: m.movementType,
        batchNumber: m.batch.batchNumber,
        quantityChange: m.quantityChange,
        balanceAfter: m.balanceAfter,
        referenceNumber: m.referenceNumber,
        reason: m.reason,
        byUser: m.createdBy.fullName,
        byRole: m.createdBy.role.name,
        isReversed: Boolean(m.reversalOf),
        reversedMovementId: m.reversedMovementId,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const reverseSchema = z.object({
  movementId: z.string().min(1),
  reason: z.string().trim().min(2, "A reason is required to reverse an entry."),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "stock:card:reverse" });
    const body = reverseSchema.parse(await req.json());

    const movement = await reverseMovementTransaction({
      userId: user.userId,
      movementId: body.movementId,
      reason: body.reason,
    });

    return NextResponse.json({ ok: true, reversalMovementId: movement.id });
  } catch (err) {
    return handleApiError(err);
  }
}
