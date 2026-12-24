import {
  PurchaseOrderStatus,
  SiteType,
  StockRequestStatus,
  TransferStatus,
} from "@prisma/client";
import type { Request, Response } from "express";
import { z } from "zod";
import { RoleCode } from "@prisma/client";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import {
  dispatchTransferTransaction,
  issueMedicineTransaction,
  receiveDeliveryTransaction,
  receiveTransferTransaction,
} from "../services/stock.service";
import {
  dispatchSchema,
  issueSchema,
  receiptSchema,
  receiveTransferSchema,
} from "../validators/stock.validator";
import { requireSiteAccess } from "../middleware/permission.middleware";

export async function listOpenOrders(_req: Request, res: Response): Promise<void> {
  const orders = await prisma.purchaseOrder.findMany({
    where: { status: { in: [PurchaseOrderStatus.OPEN, PurchaseOrderStatus.PART_DELIVERED] } },
    include: {
      supplier: true,
      deliverySite: true,
      items: { include: { medicine: { include: { packSizes: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json({ orders });
}

export async function receiveDelivery(req: Request, res: Response): Promise<void> {
  const body = receiptSchema.parse(req.body);
  const result = await receiveDeliveryTransaction({
    userId: req.user!.userId,
    purchaseOrderId: body.purchaseOrderId,
    idempotencyKey: body.idempotencyKey,
    items: body.items,
  });
  res.json({ result });
}

export async function getDispatchOptions(_req: Request, res: Response): Promise<void> {
  const warehouse = await prisma.site.findFirst({
    where: { type: SiteType.WAREHOUSE, active: true },
  });
  const [stores, submittedRequests, medicines, warehouseBalances] = await Promise.all([
    prisma.site.findMany({ where: { type: SiteType.STORE, active: true }, orderBy: { name: "asc" } }),
    prisma.stockRequest.findMany({
      where: { status: StockRequestStatus.SUBMITTED },
      include: { fromSite: true, items: { include: { medicine: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.medicine.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    warehouse
      ? prisma.stockBalance.findMany({
          where: {
            siteId: warehouse.id,
            quantity: { gt: 0 },
            batch: { returnBlocked: false },
          },
          include: { batch: true },
          orderBy: { batch: { expiryDate: "asc" } },
        })
      : Promise.resolve([]),
  ]);
  res.json({
    warehouse,
    stores,
    submittedRequests,
    medicines,
    warehouseBatches: warehouseBalances.map((balance) => ({
      batchId: balance.batchId,
      medicineId: balance.batch.medicineId,
      batchNumber: balance.batch.batchNumber,
      expiryDate: balance.batch.expiryDate,
      availableQty: balance.quantity,
      version: balance.version,
    })),
  });
}

export async function dispatch(req: Request, res: Response): Promise<void> {
  const body = dispatchSchema.parse(req.body);
  const fromSiteId =
    body.fromSiteId ||
    (await prisma.site.findFirst({ where: { type: SiteType.WAREHOUSE, active: true } }))?.id;
  if (!fromSiteId) throw new ApiError(400, "WAREHOUSE_REQUIRED", "Warehouse site is required.");
  requireSiteAccess(fromSiteId, req.user!);

  const result = await dispatchTransferTransaction({
    userId: req.user!.userId,
    fromSiteId,
    toSiteId: body.toSiteId,
    stockRequestId: body.stockRequestId,
    vehicleNumber: body.vehicleNumber,
    driverName: body.driverName,
    idempotencyKey: body.idempotencyKey,
    items: body.items,
  });
  res.status(result.deduplicated ? 200 : 201).json({ result });
}

export async function getTransfers(_req: Request, res: Response): Promise<void> {
  const transfers = await prisma.transfer.findMany({
    include: {
      fromSite: true,
      toSite: true,
      items: { include: { medicine: true, batch: true } },
    },
    orderBy: { sentAt: "desc" },
  });
  res.json({ transfers });
}

export async function getTransfer(req: Request, res: Response): Promise<void> {
  const transferId = typeof req.params.id === "string" ? req.params.id : "";
  if (!transferId) throw new ApiError(400, "VALIDATION_ERROR", "Transfer ID is required.");
  const transfer = await prisma.transfer.findFirst({
    where: { id: transferId },
    include: {
      fromSite: true,
      toSite: true,
      items: { include: { medicine: true, batch: true } },
    },
  });
  if (!transfer) throw new ApiError(404, "NOT_FOUND", "Transfer not found.");
  requireSiteAccess(transfer.toSiteId, req.user!);
  res.json({ transfer });
}

export async function receiveTransfer(req: Request, res: Response): Promise<void> {
  const body = receiveTransferSchema.parse(req.body);
  const routeTransferId = typeof req.params.id === "string" ? req.params.id : undefined;
  const transferId = routeTransferId || body.transferId;
  if (!transferId) throw new ApiError(400, "VALIDATION_ERROR", "Transfer ID is required.");
  const siteId = body.siteId || req.user!.activeSiteId || req.user!.assignedSites[0]?.id;
  requireSiteAccess(siteId, req.user!);
  const result = await receiveTransferTransaction({
    userId: req.user!.userId,
    siteId: siteId!,
    transferId,
    managerNote: body.managerNote,
    items: body.items,
  });
  res.json({ result });
}

export async function getPendingArrivals(req: Request, res: Response): Promise<void> {
  const siteId =
    (typeof req.query.siteId === "string" && req.query.siteId) ||
    req.user!.activeSiteId ||
    req.user!.assignedSites[0]?.id;
  if (siteId) requireSiteAccess(siteId, req.user!);
  const transferNumber = typeof req.query.number === "string" ? req.query.number.trim() : "";
  const pendingTransfers = await prisma.transfer.findMany({
    where: {
      ...(siteId ? { toSiteId: siteId } : {}),
      status: { in: [TransferStatus.ON_THE_VAN, TransferStatus.DISPATCHED] },
    },
    include: {
      fromSite: true,
      toSite: true,
      items: { include: { medicine: true, batch: true } },
    },
    orderBy: { sentAt: "desc" },
  });
  const transfer = transferNumber
    ? await prisma.transfer.findFirst({
        where: {
          transferNumber: { equals: transferNumber, mode: "insensitive" },
          ...(siteId ? { toSiteId: siteId } : {}),
        },
        include: {
          fromSite: true,
          toSite: true,
          items: { include: { medicine: true, batch: true } },
        },
      })
    : pendingTransfers[0] ?? null;
  res.json({ transfer, pendingTransfers });
}

export async function listIssueOptions(req: Request, res: Response): Promise<void> {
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
  const { allocateFefoBatches } = await import("../lib/business-rules.js");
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

export async function issueStock(req: Request, res: Response): Promise<void> {
  const body = issueSchema.parse(req.body);
  const siteId = body.siteId || req.user!.activeSiteId || req.user!.assignedSites[0]?.id;
  requireSiteAccess(siteId, req.user!);
  const result = await issueMedicineTransaction({
    userId: req.user!.userId,
    userRole: req.user!.role as RoleCode,
    siteId: siteId!,
    medicineId: body.medicineId,
    quantity: body.quantity,
    selectedLines: body.selectedLines,
    overrideReason: body.overrideReason,
    prescription: body.prescription,
    idempotencyKey: body.idempotencyKey,
  });
  res.json({ result });
}

export async function closeTransfer(req: Request, res: Response): Promise<void> {
  const body = z.object({
    transferId: z.string().min(1),
    resolutionNote: z.string().trim().min(2),
  }).parse(req.body);
  const transfer = await prisma.transfer.findFirst({ where: { id: body.transferId } });
  if (!transfer) throw new ApiError(404, "NOT_FOUND", "Transfer not found.");
  requireSiteAccess(transfer.fromSiteId, req.user!);
  const updated = await prisma.transfer.update({
    where: { id: transfer.id },
    data: {
      status: TransferStatus.CLOSED,
      managerNote: transfer.managerNote
        ? `${transfer.managerNote} | Closed: ${body.resolutionNote}`
        : `Closed: ${body.resolutionNote}`,
    },
  });
  res.json({ transfer: updated });
}
