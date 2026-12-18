import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PurchaseOrderStatus } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";
import { receiveDeliveryTransaction } from "@/services/stock-service";

export async function GET() {
  try {
    await requireApiUser({ permission: "delivery:receive" });

    const orders = await prisma.purchaseOrder.findMany({
      where: {
        status: { in: [PurchaseOrderStatus.OPEN, PurchaseOrderStatus.PART_DELIVERED] },
      },
      include: {
        supplier: true,
        deliverySite: true,
        items: {
          include: {
            medicine: {
              include: { packSizes: true },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ orders });
  } catch (err) {
    return handleApiError(err);
  }
}

const receiveSchema = z.object({
  purchaseOrderId: z.string().min(1),
  idempotencyKey: z.string().optional(),
  items: z.array(
    z.object({
      purchaseOrderItemId: z.string().min(1),
      arrivedNow: z.number().int().nonnegative(),
      batchNumber: z.string(),
      expiryDate: z.string(),
    })
  ),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "delivery:receive" });
    const body = receiveSchema.parse(await req.json());

    const result = await receiveDeliveryTransaction({
      userId: user.userId,
      purchaseOrderId: body.purchaseOrderId,
      idempotencyKey: body.idempotencyKey,
      items: body.items,
    });

    return NextResponse.json({ result });
  } catch (err) {
    return handleApiError(err);
  }
}
