import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { RoleCode, SiteType, StockRequestStatus } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateNextNumber, writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function GET(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "requests:view" });
    const siteId =
      req.nextUrl.searchParams.get("siteId") ||
      user.activeSiteId ||
      user.assignedSites[0]?.id;

    const warehouse = await prisma.site.findFirst({
      where: { type: SiteType.WAREHOUSE, active: true },
    });

    const isWarehouseOrAdmin =
      user.role === RoleCode.ADMINISTRATOR || user.role === RoleCode.WAREHOUSE_MANAGER;

    const [requests, medicines] = await Promise.all([
      prisma.stockRequest.findMany({
        where: isWarehouseOrAdmin ? undefined : siteId ? { fromSiteId: siteId } : undefined,
        include: {
          fromSite: true,
          toSite: true,
          requestedBy: { select: { fullName: true } },
          items: { include: { medicine: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.medicine.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
      }),
    ]);

    // Compute store stock and warehouse stock for each medicine
    const balances = await prisma.stockBalance.findMany({
      where: {
        siteId: {
          in: [siteId, warehouse?.id].filter((id): id is string => Boolean(id)),
        },
      },
      include: { batch: true },
    });

    const stockSummary = medicines.map((m) => {
      const storeQty = siteId
        ? balances
            .filter((b) => b.siteId === siteId && b.batch.medicineId === m.id)
            .reduce((s, b) => s + b.quantity, 0)
        : 0;
      const warehouseQty = warehouse
        ? balances
            .filter(
              (b) =>
                b.siteId === warehouse.id &&
                b.batch.medicineId === m.id &&
                !b.batch.returnBlocked
            )
            .reduce((s, b) => s + b.quantity, 0)
        : 0;
      return {
        id: m.id,
        name: m.name,
        unitLabel: m.unitLabel,
        storeQty,
        warehouseQty,
      };
    });

    return NextResponse.json({
      requests,
      medicines: stockSummary,
      warehouse,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const createRequestSchema = z.object({
  fromSiteId: z.string().optional(),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        medicineId: z.string().min(1),
        requestedQty: z.number().int().positive(),
      })
    )
    .min(1, "Add at least one medicine to request."),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "requests:create" });
    const body = createRequestSchema.parse(await req.json());
    const fromSiteId = body.fromSiteId || user.activeSiteId || user.assignedSites[0]?.id;

    if (!fromSiteId) {
      return NextResponse.json(
        { error: { code: "SITE_REQUIRED", message: "Store site is required." } },
        { status: 400 }
      );
    }

    const warehouse = await prisma.site.findFirst({
      where: { type: SiteType.WAREHOUSE, active: true },
    });
    if (!warehouse) {
      return NextResponse.json(
        { error: { code: "WAREHOUSE_NOT_FOUND", message: "No active warehouse configured." } },
        { status: 400 }
      );
    }

    const requestNumber = await generateNextNumber("REQ", () =>
      prisma.stockRequest.count().then((c) => c + 30)
    );

    const request = await prisma.stockRequest.create({
      data: {
        requestNumber,
        fromSiteId,
        toSiteId: warehouse.id,
        status: StockRequestStatus.SUBMITTED,
        notes: body.notes?.trim() || null,
        requestedById: user.userId,
        items: {
          create: body.items.map((i) => ({
            medicineId: i.medicineId,
            requestedQty: i.requestedQty,
          })),
        },
      },
      include: {
        fromSite: true,
        items: { include: { medicine: true } },
      },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      siteId: fromSiteId,
      action: "CREATE_STOCK_REQUEST",
      entityType: "StockRequest",
      entityId: request.id,
      details: { requestNumber, itemsCount: body.items.length },
    });

    return NextResponse.json({ request }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
