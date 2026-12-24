import type { Request, Response } from "express";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { allocateFefoBatches } from "../lib/business-rules";
import { reverseMovementTransaction } from "../services/stock.service";
import { requireSiteAccess } from "../middleware/permission.middleware";

export async function findStock(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) {
    const suggestions = await prisma.medicine.findMany({
      where: { active: true },
      select: {
        id: true,
        name: true,
        genericName: true,
        unitLabel: true,
        schedule: true,
        packSizes: { select: { packName: true, barcode: true } },
      },
      orderBy: { name: "asc" },
    });
    res.json({ suggestions, medicine: null, rows: [] });
    return;
  }

  const medicine = await prisma.medicine.findFirst({
    where: {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { genericName: { contains: q, mode: "insensitive" } },
        { packSizes: { some: { barcode: { equals: q, mode: "insensitive" } } } },
      ],
    },
    include: { packSizes: true },
  });
  if (!medicine) {
    res.json({ medicine: null, rows: [], totalInStock: 0, onVan: 0 });
    return;
  }

  const visibleSiteIds =
    user.role === "ADMINISTRATOR"
      ? undefined
      : user.assignedSites.map((site) => site.id);
  const sites = await prisma.site.findMany({
    where: { active: true, ...(visibleSiteIds ? { id: { in: visibleSiteIds } } : {}) },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
  const balances = await prisma.stockBalance.findMany({
    where: {
      ...(visibleSiteIds ? { siteId: { in: visibleSiteIds } } : {}),
      batch: { medicineId: medicine.id },
    },
    include: { batch: true },
  });

  let totalInStock = 0;
  let onVan = 0;
  const rows = sites.map((site) => {
    const siteBalances = balances
      .filter((balance) => balance.siteId === site.id && balance.quantity > 0)
      .sort((a, b) => a.batch.expiryDate.getTime() - b.batch.expiryDate.getTime());
    const transit = balances
      .filter((balance) => balance.siteId === site.id)
      .reduce((sum, balance) => sum + balance.inTransitQty, 0);
    const quantity = siteBalances.reduce((sum, balance) => sum + balance.quantity, 0);
    totalInStock += quantity;
    onVan += transit;
    return {
      siteId: site.id,
      siteName: site.name,
      isCurrentUserSite: user.activeSiteId === site.id,
      quantity,
      inTransitQty: transit,
      earliestExpiry: siteBalances[0]?.batch.expiryDate.toISOString() ?? null,
      batchNumber: siteBalances[0]?.batch.batchNumber ?? null,
    };
  });

  res.json({
    medicine: {
      id: medicine.id,
      name: medicine.name,
      genericName: medicine.genericName,
      unitLabel: medicine.unitLabel,
      schedule: medicine.schedule,
    },
    rows,
    totalInStock,
    onVan,
  });
}

export async function getStockCard(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const medicineId = typeof req.query.medicineId === "string" ? req.query.medicineId : "";
  const siteId =
    (typeof req.query.siteId === "string" && req.query.siteId) ||
    user.activeSiteId ||
    user.assignedSites[0]?.id;
  if (!medicineId || !siteId) {
    throw new ApiError(400, "VALIDATION_ERROR", "Medicine and site are required.");
  }
  requireSiteAccess(siteId, user);
  const [medicine, site, movements] = await Promise.all([
    prisma.medicine.findFirst({ where: { id: medicineId } }),
    prisma.site.findFirst({ where: { id: siteId } }),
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
  if (!medicine || !site) throw new ApiError(404, "NOT_FOUND", "Resource not found.");

  res.json({
    medicine,
    site,
    movements: movements.map((movement) => ({
      id: movement.id,
      createdAt: movement.createdAt,
      movementType: movement.movementType,
      batchNumber: movement.batch.batchNumber,
      quantityChange: movement.quantityChange,
      balanceAfter: movement.balanceAfter,
      referenceNumber: movement.referenceNumber,
      reason: movement.reason,
      byUser: movement.createdBy.fullName,
      byRole: movement.createdBy.role.name,
      isReversed: Boolean(movement.reversalOf),
      reversedMovementId: movement.reversedMovementId,
    })),
  });
}

export async function reverseStockMovement(req: Request, res: Response): Promise<void> {
  const { movementId, reason } = req.body as { movementId: string; reason: string };
  const movement = await reverseMovementTransaction({
    userId: req.user!.userId,
    movementId,
    reason,
  });
  res.json({ ok: true, reversalMovementId: movement.id });
}

export async function getStockByProduct(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const productId = typeof req.query.productId === "string" ? req.query.productId : "";
  if (!productId) throw new ApiError(400, "VALIDATION_ERROR", "productId is required.");
  const visibleSiteIds =
    user.role === "ADMINISTRATOR" ? undefined : user.assignedSites.map((site) => site.id);
  const medicine = await prisma.medicine.findFirst({ where: { id: productId } });
  if (!medicine) throw new ApiError(404, "NOT_FOUND", "Resource not found.");

  const balances = await prisma.stockBalance.findMany({
    where: {
      batch: { medicineId: productId },
      ...(visibleSiteIds ? { siteId: { in: visibleSiteIds } } : {}),
    },
    include: { batch: true, site: true, rack: true },
    orderBy: [{ site: { name: "asc" } }, { batch: { expiryDate: "asc" } }],
  });
  res.json({
    product: medicine,
    stock: balances.map((balance) => ({
      siteId: balance.siteId,
      siteName: balance.site.name,
      rack: balance.rack?.code ?? null,
      batchId: balance.batchId,
      batchNumber: balance.batch.batchNumber,
      expiryDate: balance.batch.expiryDate,
      quantity: balance.quantity,
      inTransitQty: balance.inTransitQty,
      version: balance.version,
    })),
  });
}

export async function getIssueOptions(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const siteId =
    (typeof req.query.siteId === "string" && req.query.siteId) ||
    user.activeSiteId ||
    user.assignedSites[0]?.id;
  const medicineId = typeof req.query.medicineId === "string" ? req.query.medicineId : "";
  const quantity = Number(req.query.quantity || 1);
  const medicines = await prisma.medicine.findMany({
    where: { active: true },
    select: {
      id: true, name: true, genericName: true, unitLabel: true, schedule: true,
      packSizes: { select: { barcode: true, packName: true } },
    },
    orderBy: { name: "asc" },
  });
  if (!medicineId || !siteId) {
    res.json({ medicines, batches: [], allocations: [] });
    return;
  }
  requireSiteAccess(siteId, user);
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Quantity must be a positive integer.");
  }
  const medicine = await prisma.medicine.findFirst({ where: { id: medicineId } });
  if (!medicine) throw new ApiError(404, "NOT_FOUND", "Medicine not found.");
  const balances = await prisma.stockBalance.findMany({
    where: { siteId, batch: { medicineId }, quantity: { gt: 0 } },
    include: { batch: true, rack: true },
    orderBy: { batch: { expiryDate: "asc" } },
  });
  const fefo = allocateFefoBatches(balances.map((balance) => ({
    batchId: balance.batchId,
    batchNumber: balance.batch.batchNumber,
    expiryDate: balance.batch.expiryDate,
    rackCode: balance.rack?.code ?? null,
    availableQty: balance.quantity,
    returnBlocked: balance.batch.returnBlocked,
  })), quantity);
  res.json({
    medicines,
    medicine,
    batches: balances.map((balance) => ({
      batchId: balance.batchId,
      batchNumber: balance.batch.batchNumber,
      expiryDate: balance.batch.expiryDate,
      rackCode: balance.rack?.code ?? "—",
      availableQty: balance.quantity,
      returnBlocked: balance.batch.returnBlocked,
      version: balance.version,
    })),
    allocations: fefo.allocations,
    shortfall: fefo.shortfall,
  });
}
