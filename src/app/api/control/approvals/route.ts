import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  AdjustmentStatus,
  ApprovalDecision,
  RoleCode,
  StockCountItemStatus,
} from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";
import {
  canRoleApproveAdjustment,
  canRoleApproveCountDifference,
} from "@/lib/business-rules";
import {
  decideCountItemTransaction,
  decideStockAdjustmentTransaction,
} from "@/services/stock-service";

export async function GET() {
  try {
    const user = await requireApiUser({ permission: "count:approve" });
    const isAdmin = user.role === RoleCode.ADMINISTRATOR;
    const isWarehouse = user.role === RoleCode.WAREHOUSE_MANAGER;
    const siteFilter =
      isAdmin || isWarehouse || !user.activeSiteId
        ? undefined
        : { siteId: user.activeSiteId };

    const [countItems, adjustments] = await Promise.all([
      prisma.stockCountItem.findMany({
        where: {
          status: StockCountItemStatus.PENDING,
          stockCount: siteFilter,
        },
        include: {
          stockCount: {
            include: {
              site: true,
              rack: true,
              countedBy: { select: { fullName: true } },
            },
          },
          medicine: true,
          batch: true,
        },
        orderBy: { stockCount: { submittedAt: "desc" } },
      }),
      prisma.stockAdjustment.findMany({
        where: {
          status: AdjustmentStatus.PENDING,
          ...siteFilter,
        },
        include: {
          site: true,
          medicine: true,
          batch: true,
          requestedBy: { select: { fullName: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return NextResponse.json({
      countItems: countItems.map((ci) => {
        const expected = ci.expectedQty ?? 0;
        const counted = ci.countedQty ?? 0;
        const canApprove = canRoleApproveCountDifference(user.role, expected, counted);
        return {
          id: ci.id,
          countNumber: ci.stockCount.countNumber,
          siteName: ci.stockCount.site.name,
          rackCode: ci.stockCount.rack?.code ?? "—",
          countedBy: ci.stockCount.countedBy.fullName,
          medicineId: ci.medicineId,
          medicineName: ci.medicine.name,
          unitLabel: ci.medicine.unitLabel,
          batchNumber: ci.batch.batchNumber,
          expectedQty: expected,
          countedQty: counted,
          difference: counted - expected,
          canYouApprove: canApprove,
          whoCanApprove: canApprove ? "You" : "Warehouse manager or admin",
        };
      }),
      adjustments: adjustments.map((adj) => ({
        id: adj.id,
        adjustmentNumber: adj.adjustmentNumber,
        siteName: adj.site.name,
        medicineName: adj.medicine.name,
        batchNumber: adj.batch.batchNumber,
        quantityChange: adj.quantityChange,
        reason: adj.reason,
        note: adj.note,
        requiresAdmin: adj.requiresAdmin,
        requestedBy: adj.requestedBy.fullName,
        canYouApprove: canRoleApproveAdjustment(user.role, adj.quantityChange),
        createdAt: adj.createdAt,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const decideSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("COUNT"),
    itemId: z.string().min(1),
    action: z.enum(["APPROVE", "RECOUNT"]),
    reason: z.string().trim().min(1, "A reason is required."),
  }),
  z.object({
    kind: z.literal("ADJUSTMENT"),
    adjustmentId: z.string().min(1),
    decision: z.nativeEnum(ApprovalDecision),
    comment: z.string().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "count:approve" });
    const body = decideSchema.parse(await req.json());

    if (body.kind === "COUNT") {
      const result = await decideCountItemTransaction({
        userId: user.userId,
        userRole: user.role,
        stockCountItemId: body.itemId,
        action: body.action,
        reason: body.reason,
      });
      return NextResponse.json({ result });
    } else {
      const result = await decideStockAdjustmentTransaction({
        userId: user.userId,
        userRole: user.role,
        adjustmentId: body.adjustmentId,
        decision: body.decision,
        comment: body.comment,
      });
      return NextResponse.json({ result });
    }
  } catch (err) {
    return handleApiError(err);
  }
}
