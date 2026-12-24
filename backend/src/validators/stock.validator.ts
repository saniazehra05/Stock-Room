import { z } from "zod";

export const issueSchema = z.object({
  siteId: z.string().optional(),
  medicineId: z.string().min(1),
  quantity: z.number().int().positive(),
  selectedLines: z.array(z.object({
    batchId: z.string().min(1),
    quantity: z.number().int().positive(),
    expectedVersion: z.number().int().optional(),
  })).optional(),
  overrideReason: z.string().optional(),
  prescription: z.object({
    doctorName: z.string().trim().min(1),
    registrationNumber: z.string().trim().min(1),
    prescriptionDate: z.string().date(),
  }).optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export const dispatchSchema = z.object({
  fromSiteId: z.string().optional(),
  toSiteId: z.string().min(1),
  stockRequestId: z.string().optional(),
  vehicleNumber: z.string().trim().max(40).optional(),
  driverName: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
  items: z.array(z.object({
    medicineId: z.string().min(1),
    batchId: z.string().min(1),
    requestedQty: z.number().int().nonnegative().optional(),
    sendQty: z.number().int().positive(),
    overrideReason: z.string().trim().max(500).optional(),
    expectedVersion: z.number().int().nonnegative().optional(),
  })).min(1),
});

export const receiveTransferSchema = z.object({
  siteId: z.string().optional(),
  transferId: z.string().min(1).optional(),
  managerNote: z.string().trim().max(1000).optional(),
  items: z.array(z.object({
    transferItemId: z.string().min(1),
    arrivedQty: z.number().int().nonnegative(),
  })).min(1),
});

export const receiptSchema = z.object({
  purchaseOrderId: z.string().min(1),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
  items: z.array(z.object({
    purchaseOrderItemId: z.string().min(1),
    arrivedNow: z.number().int().nonnegative(),
    batchNumber: z.string().trim().max(100),
    expiryDate: z.string().date(),
  })).min(1),
});

export const countSchema = z.object({
  siteId: z.string().optional(),
  rackId: z.string().min(1),
  mode: z.enum(["DRAFT", "SUBMIT"]),
  items: z.array(z.object({
    medicineId: z.string().min(1),
    batchId: z.string().min(1),
    countedQty: z.number().int().nonnegative().nullable(),
  })).min(1),
});

export const countApprovalSchema = z.object({
  action: z.enum(["APPROVE", "RECOUNT"]),
  reason: z.string().trim().min(1),
});
