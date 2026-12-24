import { SupplierReturnStatus } from "@prisma/client";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { BUSINESS_THRESHOLDS, isExpiringWithinWindow } from "../lib/business-rules";
import {
  confirmSupplierReturnTransaction,
  putBatchesOnReturnTransaction,
} from "../services/stock.service";

export async function getExpiringReturns(req: Request, res: Response): Promise<void> {
  const supplierId =
    typeof req.query.supplierId === "string" ? req.query.supplierId : undefined;
  const asOnDate = z.string().date().optional().parse(req.query.date ?? req.query.asOnDate);
  const date = asOnDate ? new Date(`${asOnDate}T00:00:00.000Z`) : new Date();
  const asOnDateValue = date.toISOString().slice(0, 10);
  const [suppliers, balances, returns, organization] = await Promise.all([
    prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    prisma.stockBalance.findMany({
      where: {
        quantity: { gt: 0 },
        ...(supplierId ? { batch: { supplierId } } : {}),
      },
      include: {
        site: true,
        batch: { include: { medicine: true, supplier: true } },
      },
      orderBy: { batch: { expiryDate: "asc" } },
    }),
    prisma.supplierReturn.findMany({
      include: {
        supplier: true,
        preparedBy: { select: { fullName: true } },
        approvedBy: { select: { fullName: true } },
        items: { include: { site: true, medicine: true, batch: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.organization.findFirst(),
  ]);
  const selectedSupplier =
    suppliers.find((supplier) => supplier.id === supplierId) || suppliers[0] || null;
  const windowDays =
    selectedSupplier?.returnWindowDays ?? BUSINESS_THRESHOLDS.DEFAULT_RETURN_WINDOW_DAYS;
  const rows = balances
    .filter((balance) => {
      if (
        selectedSupplier &&
        balance.batch.supplierId &&
        balance.batch.supplierId !== selectedSupplier.id
      ) return false;
      const returnWindow = balance.batch.supplier?.returnWindowDays ?? windowDays;
      return isExpiringWithinWindow(balance.batch.expiryDate, date, returnWindow);
    })
    .map((balance) => ({
      balanceId: balance.id,
      siteId: balance.siteId,
      siteName: balance.site.name,
      medicineId: balance.batch.medicineId,
      medicineName: balance.batch.medicine.name,
      batchId: balance.batchId,
      batchNumber: balance.batch.batchNumber,
      expiryDate: balance.batch.expiryDate,
      quantity: balance.quantity,
      cost: Number((Number(balance.batch.costPerUnit) * balance.quantity).toFixed(2)),
      returnBlocked: balance.batch.returnBlocked,
      supplierId: balance.batch.supplierId,
      supplierName: balance.batch.supplier?.name ?? "Unknown supplier",
    }));

  res.json({
    suppliers,
    selectedSupplier,
    windowDays,
    asOnDate: asOnDateValue,
    rows,
    totalCost: Number(rows.reduce((sum, row) => sum + row.cost, 0).toFixed(2)),
    returns,
    organization,
  });
}

export async function manageSupplierReturn(req: Request, res: Response): Promise<void> {
  const body = z.discriminatedUnion("action", [
    z.object({
      action: z.literal("PUT_ON_RETURN"),
      supplierId: z.string().min(1),
      items: z.array(z.object({
        siteId: z.string().min(1),
        batchId: z.string().min(1),
      })).min(1),
      idempotencyKey: z.string().trim().min(1).max(128).optional(),
    }),
    z.object({
      action: z.literal("CONFIRM_RETURNED"),
      supplierReturnId: z.string().min(1),
    }),
  ]).parse(req.body);

  if (body.action === "PUT_ON_RETURN") {
    const created = await putBatchesOnReturnTransaction({
      userId: req.user!.userId,
      supplierId: body.supplierId,
      items: body.items,
      idempotencyKey: body.idempotencyKey,
    });
    res.status(201).json({ supplierReturn: created });
    return;
  }

  const updated = await confirmSupplierReturnTransaction({
    userId: req.user!.userId,
    supplierReturnId: body.supplierReturnId,
  });
  if (!updated) throw new ApiError(404, "NOT_FOUND", "Supplier return not found.");
  res.json({ supplierReturn: updated, status: SupplierReturnStatus.CONFIRMED_RETURNED });
}
