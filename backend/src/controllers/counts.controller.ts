import {
  RoleCode,
  StockCountItemStatus,
  StockCountStatus,
} from "@prisma/client";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { writeAuditLog, generateNextNumber } from "../lib/audit";
import { requireSiteAccess } from "../middleware/permission.middleware";
import { decideCountItemTransaction } from "../services/stock.service";
import { countApprovalSchema, countSchema } from "../validators/stock.validator";

export async function getBlindCount(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const siteId =
    (typeof req.query.siteId === "string" && req.query.siteId) ||
    user.activeSiteId ||
    user.assignedSites[0]?.id;
  const requestedRackId = typeof req.query.rackId === "string" ? req.query.rackId : "";
  if (!siteId) {
    res.json({ racks: [], rack: null, items: [] });
    return;
  }
  requireSiteAccess(siteId, user);
  const racks = await prisma.rack.findMany({
    where: { siteId, active: true },
    orderBy: { code: "asc" },
  });
  const rack =
    racks.find((candidate) => candidate.id === requestedRackId) ||
    racks.find((candidate) => candidate.code === "R2") ||
    racks[0] ||
    null;
  if (!rack) {
    res.json({ racks, rack: null, items: [] });
    return;
  }

  const [draft, balances] = await Promise.all([
    prisma.stockCount.findFirst({
      where: {
        siteId,
        rackId: rack.id,
        status: { in: [StockCountStatus.DRAFT, StockCountStatus.RECOUNT_REQUESTED] },
      },
      include: { items: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.stockBalance.findMany({
      where: { siteId, rackId: rack.id, quantity: { gt: 0 } },
      include: { batch: { include: { medicine: true } } },
      orderBy: { batch: { expiryDate: "asc" } },
    }),
  ]);
  res.json({
    siteId,
    racks,
    rack,
    draftCountId: draft?.id ?? null,
    items: balances.map((balance) => ({
      medicineId: balance.batch.medicineId,
      medicineName: balance.batch.medicine.name,
      batchId: balance.batchId,
      batchNumber: balance.batch.batchNumber,
      expiryDate: balance.batch.expiryDate,
      countedQty:
        draft?.items.find(
          (item) => item.batchId === balance.batchId && item.medicineId === balance.batch.medicineId
        )?.countedQty ?? null,
    })),
  });
}

export async function submitBlindCount(req: Request, res: Response): Promise<void> {
  const body = countSchema.parse(req.body);
  const user = req.user!;
  const siteId = body.siteId || user.activeSiteId || user.assignedSites[0]?.id;
  requireSiteAccess(siteId, user);
  const rack = await prisma.rack.findFirst({
    where: { id: body.rackId, siteId, active: true },
  });
  if (!rack) throw new ApiError(404, "NOT_FOUND", "Rack not found.");
  if (body.mode === "SUBMIT" && body.items.some((item) => item.countedQty === null)) {
    throw new ApiError(
      400,
      "INCOMPLETE_COUNT",
      "Enter counted quantities for all lines before submitting for approval."
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.stockCount.deleteMany({
      where: { siteId, rackId: rack.id, status: StockCountStatus.DRAFT },
    });
    const countNumber = await generateNextNumber("CNT", () => tx.stockCount.count());
    const balances = await tx.stockBalance.findMany({
      where: { siteId, batchId: { in: body.items.map((item) => item.batchId) } },
    });
    for (const item of body.items) {
      const batch = await tx.batch.findFirst({
        where: { id: item.batchId, medicineId: item.medicineId },
      });
      if (!batch) throw new ApiError(404, "NOT_FOUND", "Count item not found.");
    }

    const created = await tx.stockCount.create({
      data: {
        countNumber,
        siteId: siteId!,
        rackId: rack.id,
        status: body.mode === "SUBMIT" ? StockCountStatus.PENDING_APPROVAL : StockCountStatus.DRAFT,
        countedById: user.userId,
        submittedAt: body.mode === "SUBMIT" ? new Date() : null,
        items: {
          create: body.items.map((item) => {
            const expectedQty =
              body.mode === "SUBMIT"
                ? balances.find((balance) => balance.batchId === item.batchId)?.quantity ?? 0
                : null;
            return {
              medicineId: item.medicineId,
              batchId: item.batchId,
              expectedQty,
              countedQty: item.countedQty,
              difference:
                body.mode === "SUBMIT" && item.countedQty !== null
                  ? item.countedQty - expectedQty!
                  : null,
              status: StockCountItemStatus.PENDING,
            };
          }),
        },
      },
    });
    await writeAuditLog(tx, {
      userId: user.userId,
      siteId,
      action: body.mode === "SUBMIT" ? "SUBMIT_BLIND_COUNT" : "SAVE_BLIND_COUNT_DRAFT",
      entityType: "StockCount",
      entityId: created.id,
      details: { countNumber, rackId: rack.id, linesCount: body.items.length },
    });
    return created;
  });
  res.json({ countId: result.id, countNumber: result.countNumber, status: result.status });
}

export async function getApprovals(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const siteFilter =
    user.role === "ADMINISTRATOR" ||
    user.role === "WAREHOUSE_MANAGER" ||
    !user.activeSiteId
      ? undefined
      : { siteId: user.activeSiteId };
  const [countItems, adjustments] = await Promise.all([
    prisma.stockCountItem.findMany({
      where: { status: StockCountItemStatus.PENDING, stockCount: siteFilter },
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
      where: { status: "PENDING", ...siteFilter },
      include: {
        site: true,
        medicine: true,
        batch: true,
        requestedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  res.json({
    countItems: countItems.map((item) => ({
      id: item.id,
      countNumber: item.stockCount.countNumber,
      siteName: item.stockCount.site.name,
      rackCode: item.stockCount.rack?.code ?? "—",
      countedBy: item.stockCount.countedBy.fullName,
      medicineId: item.medicineId,
      medicineName: item.medicine.name,
      unitLabel: item.medicine.unitLabel,
      batchNumber: item.batch.batchNumber,
      expectedQty: item.expectedQty ?? 0,
      countedQty: item.countedQty ?? 0,
      difference: (item.countedQty ?? 0) - (item.expectedQty ?? 0),
    })),
    adjustments,
  });
}

export async function decideApproval(req: Request, res: Response): Promise<void> {
  const body = z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("COUNT"),
      itemId: z.string().min(1),
      action: z.enum(["APPROVE", "RECOUNT"]),
      reason: z.string().trim().min(1),
    }),
    z.object({
      kind: z.literal("ADJUSTMENT"),
      adjustmentId: z.string().min(1),
      decision: z.enum(["APPROVED", "REJECTED"]),
      comment: z.string().optional(),
    }),
  ]).parse(req.body);
  if (body.kind === "COUNT") {
    const result = await decideCountItemTransaction({
      userId: req.user!.userId,
      userRole: req.user!.role as RoleCode,
      stockCountItemId: body.itemId,
      action: body.action,
      reason: body.reason,
    });
    res.json({ result });
    return;
  }

  const { decideStockAdjustmentTransaction } = await import("../services/stock.service.js");
  const result = await decideStockAdjustmentTransaction({
    userId: req.user!.userId,
    userRole: req.user!.role as RoleCode,
    adjustmentId: body.adjustmentId,
    decision: body.decision,
    comment: body.comment,
  });
  res.json({ result });
}

export async function approveCount(req: Request, res: Response): Promise<void> {
  const body = countApprovalSchema.extend({ itemId: z.string().min(1) }).parse(req.body);
  const countId = typeof req.params.id === "string" ? req.params.id : "";
  if (!countId) throw new ApiError(400, "VALIDATION_ERROR", "Count ID is required.");
  const item = await prisma.stockCountItem.findFirst({
    where: { id: body.itemId, stockCountId: countId },
    select: { id: true },
  });
  if (!item) throw new ApiError(404, "NOT_FOUND", "Count item not found.");
  const result = await decideCountItemTransaction({
    userId: req.user!.userId,
    userRole: req.user!.role as RoleCode,
    stockCountItemId: item.id,
    action: body.action,
    reason: body.reason,
  });
  res.json({ result });
}
