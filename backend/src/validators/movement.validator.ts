import { z } from "zod";

export const purchaseOrderSchema = z.object({
  supplierId: z.string().trim().min(1),
  deliverySiteId: z.string().trim().min(1),
  orderDate: z.string().trim().min(1),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
  items: z.array(z.object({
    medicineId: z.string().trim().min(1),
    packSizeId: z.string().trim().nullable().optional(),
    packName: z.string().trim().min(1),
    unitsInPack: z.number().int().positive(),
    packsOrdered: z.number().int().positive(),
    costPerPack: z.number().nonnegative(),
  })).min(1),
});

export const stockRequestSchema = z.object({
  fromSiteId: z.string().trim().min(1).optional(),
  notes: z.string().optional(),
  items: z.array(z.object({
    medicineId: z.string().trim().min(1),
    requestedQty: z.number().int().positive(),
  })).min(1),
});
