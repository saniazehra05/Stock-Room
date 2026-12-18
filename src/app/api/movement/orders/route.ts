import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PurchaseOrderStatus } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateNextNumber, writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    await requireApiUser({ permission: "po:view" });

    const [orders, suppliers, sites, medicines] = await Promise.all([
      prisma.purchaseOrder.findMany({
        include: {
          supplier: true,
          deliverySite: true,
          items: { include: { medicine: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
      prisma.site.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
      prisma.medicine.findMany({
        where: { active: true },
        include: { packSizes: { orderBy: { unitsInPack: "asc" } } },
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json({ orders, suppliers, sites, medicines });
  } catch (err) {
    return handleApiError(err);
  }
}

const createOrderSchema = z.object({
  supplierId: z.string().min(1, "Supplier is required."),
  deliverySiteId: z.string().min(1, "Delivery location is required."),
  orderDate: z.string().min(1, "Order date is required."),
  idempotencyKey: z.string().optional(),
  items: z
    .array(
      z.object({
        medicineId: z.string().min(1),
        packSizeId: z.string().optional().nullable(),
        packName: z.string().min(1),
        unitsInPack: z.number().int().positive(),
        packsOrdered: z.number().int().positive(),
        costPerPack: z.number().nonnegative(),
      })
    )
    .min(1, "Add at least one medicine to the purchase order."),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "po:create" });
    const data = createOrderSchema.parse(await req.json());

    if (data.idempotencyKey) {
      const existing = await prisma.purchaseOrder.findUnique({
        where: { idempotencyKey: data.idempotencyKey },
      });
      if (existing) {
        return NextResponse.json({ order: existing, deduplicated: true });
      }
    }

    const computedItems = data.items.map((item) => {
      const unitsOrdered = item.packsOrdered * item.unitsInPack;
      const lineTotal = Number((item.packsOrdered * item.costPerPack).toFixed(2));
      return {
        ...item,
        unitsOrdered,
        lineTotal,
      };
    });

    const totalAmount = Number(
      computedItems.reduce((sum, i) => sum + i.lineTotal, 0).toFixed(2)
    );

    const orderNumber = await generateNextNumber("PO", () =>
      prisma.purchaseOrder.count().then((c) => c + 141)
    );

    const order = await prisma.purchaseOrder.create({
      data: {
        orderNumber,
        supplierId: data.supplierId,
        deliverySiteId: data.deliverySiteId,
        orderDate: new Date(data.orderDate),
        status: PurchaseOrderStatus.OPEN,
        totalAmount,
        createdById: user.userId,
        idempotencyKey: data.idempotencyKey ?? null,
        items: {
          create: computedItems.map((i) => ({
            medicineId: i.medicineId,
            packSizeId: i.packSizeId ?? null,
            packName: i.packName,
            unitsInPack: i.unitsInPack,
            packsOrdered: i.packsOrdered,
            unitsOrdered: i.unitsOrdered,
            costPerPack: i.costPerPack,
            lineTotal: i.lineTotal,
          })),
        },
      },
      include: {
        supplier: true,
        deliverySite: true,
        items: { include: { medicine: true } },
      },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      siteId: data.deliverySiteId,
      action: "CREATE_PURCHASE_ORDER",
      entityType: "PurchaseOrder",
      entityId: order.id,
      details: { orderNumber, totalAmount },
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
