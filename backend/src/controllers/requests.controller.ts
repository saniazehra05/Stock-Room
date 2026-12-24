import { RoleCode, SiteType, StockRequestStatus } from "@prisma/client";
import type { Request, Response } from "express";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { generateNextNumber, writeAuditLog } from "../lib/audit";
import { requireSiteAccess } from "../middleware/permission.middleware";
import { stockRequestSchema } from "../validators/movement.validator";

export async function list(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const requestedSiteId = typeof req.query.siteId === "string" ? req.query.siteId : undefined;
  const siteId = requestedSiteId || user.activeSiteId || user.assignedSites[0]?.id;
  const canViewAll =
    user.role === RoleCode.ADMINISTRATOR || user.role === RoleCode.WAREHOUSE_MANAGER;
  if (siteId && !canViewAll) requireSiteAccess(siteId, user);
  const warehouse = await prisma.site.findFirst({
    where: { type: SiteType.WAREHOUSE, active: true },
  });
  const requestsPromise =
    canViewAll || siteId
      ? prisma.stockRequest.findMany({
          where: canViewAll ? undefined : { fromSiteId: siteId },
          include: {
            fromSite: true,
            toSite: true,
            requestedBy: { select: { fullName: true } },
            items: { include: { medicine: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]);
  const [requests, medicines, balances] = await Promise.all([
    requestsPromise,
    prisma.medicine.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    prisma.stockBalance.findMany({
      where: {
        siteId: { in: [siteId, warehouse?.id].filter((id): id is string => Boolean(id)) },
      },
      include: { batch: true },
    }),
  ]);
  const medicineSummary = medicines.map((medicine) => {
    const storeQty = siteId
      ? balances
          .filter((balance) =>
            balance.siteId === siteId && balance.batch.medicineId === medicine.id
          )
          .reduce((sum, balance) => sum + balance.quantity, 0)
      : 0;
    const warehouseQty = warehouse
      ? balances
          .filter(
            (balance) =>
              balance.siteId === warehouse.id &&
              balance.batch.medicineId === medicine.id &&
              !balance.batch.returnBlocked
          )
          .reduce((sum, balance) => sum + balance.quantity, 0)
      : 0;
    return {
      id: medicine.id,
      name: medicine.name,
      unitLabel: medicine.unitLabel,
      storeQty,
      warehouseQty,
    };
  });
  res.json({ requests, medicines: medicineSummary, warehouse });
}

export async function create(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const body = stockRequestSchema.parse(req.body);
  const fromSiteId = body.fromSiteId || user.activeSiteId || user.assignedSites[0]?.id;
  if (!fromSiteId) throw new ApiError(400, "SITE_REQUIRED", "Store site is required.");
  requireSiteAccess(fromSiteId, user);
  const [source, warehouse] = await Promise.all([
    prisma.site.findFirst({ where: { id: fromSiteId, active: true, type: SiteType.STORE } }),
    prisma.site.findFirst({ where: { type: SiteType.WAREHOUSE, active: true } }),
  ]);
  if (!source) throw new ApiError(404, "NOT_FOUND", "Store site not found.");
  if (!warehouse) {
    throw new ApiError(400, "WAREHOUSE_NOT_FOUND", "No active warehouse configured.");
  }
  const requestNumber = await generateNextNumber("REQ", () =>
    prisma.stockRequest.count().then((count) => count + 30)
  );
  const stockRequest = await prisma.stockRequest.create({
    data: {
      requestNumber,
      fromSiteId,
      toSiteId: warehouse.id,
      status: StockRequestStatus.SUBMITTED,
      notes: body.notes?.trim() || null,
      requestedById: user.userId,
      items: {
        create: body.items.map((item) => ({
          medicineId: item.medicineId,
          requestedQty: item.requestedQty,
        })),
      },
    },
    include: { fromSite: true, items: { include: { medicine: true } } },
  });
  await writeAuditLog(prisma, {
    userId: user.userId,
    siteId: fromSiteId,
    action: "CREATE_STOCK_REQUEST",
    entityType: "StockRequest",
    entityId: stockRequest.id,
    details: { requestNumber, itemsCount: body.items.length },
  });
  res.status(201).json({ request: stockRequest });
}
