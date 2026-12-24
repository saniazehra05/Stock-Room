import { PurchaseOrderStatus, SiteType } from "@prisma/client";
import type { Request, Response } from "express";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { generateNextNumber, writeAuditLog } from "../lib/audit";
import { purchaseOrderSchema } from "../validators/movement.validator";

export async function list(_req: Request, res: Response): Promise<void> {
  const [orders, suppliers, sites, medicines] = await Promise.all([
    prisma.purchaseOrder.findMany({
      include: { supplier: true, deliverySite: true, items: { include: { medicine: true } } },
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
  res.json({ orders, suppliers, sites, medicines });
}

export async function create(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const body = purchaseOrderSchema.parse(req.body);
  const orderDate = new Date(body.orderDate);
  if (Number.isNaN(orderDate.getTime())) {
    throw new ApiError(400, "VALIDATION_ERROR", "Order date is invalid.");
  }
  if (body.idempotencyKey) {
    const existing = await prisma.purchaseOrder.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: user.organizationId,
          idempotencyKey: body.idempotencyKey,
        },
      },
    });
    if (existing) {
      res.json({ order: existing, deduplicated: true });
      return;
    }
  }
  const [supplier, site] = await Promise.all([
    prisma.supplier.findFirst({ where: { id: body.supplierId, active: true } }),
    prisma.site.findFirst({
      where: { id: body.deliverySiteId, active: true, type: SiteType.WAREHOUSE },
    }),
  ]);
  if (!supplier || !site) throw new ApiError(404, "NOT_FOUND", "Supplier or delivery site not found.");

  const computedItems = body.items.map((item) => ({
    ...item,
    unitsOrdered: item.packsOrdered * item.unitsInPack,
    lineTotal: Number((item.packsOrdered * item.costPerPack).toFixed(2)),
  }));
  const totalAmount = Number(
    computedItems.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2)
  );
  const orderNumber = await generateNextNumber("PO", () =>
    prisma.purchaseOrder.count().then((count) => count + 141)
  );
  const order = await prisma.purchaseOrder.create({
    data: {
      orderNumber,
      supplierId: body.supplierId,
      deliverySiteId: body.deliverySiteId,
      orderDate,
      status: PurchaseOrderStatus.OPEN,
      totalAmount,
      createdById: user.userId,
      idempotencyKey: body.idempotencyKey ?? null,
      items: {
        create: computedItems.map((item) => ({
          medicineId: item.medicineId,
          packSizeId: item.packSizeId ?? null,
          packName: item.packName,
          unitsInPack: item.unitsInPack,
          packsOrdered: item.packsOrdered,
          unitsOrdered: item.unitsOrdered,
          costPerPack: item.costPerPack,
          lineTotal: item.lineTotal,
        })),
      },
    },
    include: { supplier: true, deliverySite: true, items: { include: { medicine: true } } },
  });
  await writeAuditLog(prisma, {
    userId: user.userId,
    siteId: body.deliverySiteId,
    action: "CREATE_PURCHASE_ORDER",
    entityType: "PurchaseOrder",
    entityId: order.id,
    details: { orderNumber, totalAmount },
  });
  res.status(201).json({ order });
}
