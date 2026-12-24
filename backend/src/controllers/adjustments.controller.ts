import { AdjustmentReason, RoleCode } from "@prisma/client";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { requireSiteAccess } from "../middleware/permission.middleware";
import { createStockAdjustmentTransaction } from "../services/stock.service";

const createAdjustmentSchema = z.object({
  siteId: z.string().trim().min(1).optional(),
  medicineId: z.string().trim().min(1),
  batchId: z.string().trim().min(1),
  quantityChange: z.number().int().refine((quantity) => quantity !== 0),
  reason: z.nativeEnum(AdjustmentReason),
  note: z.string().optional(),
  idempotencyKey: z.string().trim().min(1).max(128).optional(),
});

export async function list(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const requestedSiteId = typeof req.query.siteId === "string" ? req.query.siteId : undefined;
  const siteId = requestedSiteId || user.activeSiteId || user.assignedSites[0]?.id;
  if (siteId) requireSiteAccess(siteId, user);
  const canViewAll = user.role === RoleCode.ADMINISTRATOR || user.role === RoleCode.WAREHOUSE_MANAGER;
  const whereSite = siteId ? { siteId } : undefined;
  const adjustmentsPromise =
    siteId || canViewAll
      ? prisma.stockAdjustment.findMany({
          where: whereSite,
          include: {
            site: true,
            medicine: true,
            batch: true,
            requestedBy: { select: { fullName: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 25,
        })
      : Promise.resolve([]);
  const [balances, adjustments] = await Promise.all([
    siteId || canViewAll
      ? prisma.stockBalance.findMany({
          where: whereSite,
          include: { batch: { include: { medicine: true } } },
          orderBy: { batch: { medicine: { name: "asc" } } },
        })
      : Promise.resolve([]),
    adjustmentsPromise,
  ]);
  res.json({
    siteId,
    balances: balances.map((balance) => ({
      batchId: balance.batchId,
      batchNumber: balance.batch.batchNumber,
      medicineId: balance.batch.medicineId,
      medicineName: balance.batch.medicine.name,
      expiryDate: balance.batch.expiryDate,
      quantity: balance.quantity,
    })),
    adjustments,
  });
}

export async function create(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const body = createAdjustmentSchema.parse(req.body);
  const siteId = body.siteId || user.activeSiteId || user.assignedSites[0]?.id;
  if (!siteId) throw new ApiError(400, "SITE_REQUIRED", "Site is required.");
  requireSiteAccess(siteId, user);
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
  res.status(201).json({ adjustment });
}
