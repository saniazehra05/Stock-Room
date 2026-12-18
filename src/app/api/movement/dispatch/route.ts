import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SiteType, StockRequestStatus } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";
import { dispatchTransferTransaction } from "@/services/stock-service";

export async function GET() {
  try {
    await requireApiUser({ permission: "dispatch:create" });

    const warehouse = await prisma.site.findFirst({
      where: { type: SiteType.WAREHOUSE, active: true },
    });

    const [stores, submittedRequests, medicines, warehouseBalances] = await Promise.all([
      prisma.site.findMany({
        where: { type: SiteType.STORE, active: true },
        orderBy: { name: "asc" },
      }),
      prisma.stockRequest.findMany({
        where: { status: StockRequestStatus.SUBMITTED },
        include: {
          fromSite: true,
          items: { include: { medicine: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.medicine.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
      }),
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

    return NextResponse.json({
      warehouse,
      stores,
      submittedRequests,
      medicines,
      warehouseBatches: warehouseBalances.map((b) => ({
        batchId: b.batchId,
        medicineId: b.batch.medicineId,
        batchNumber: b.batch.batchNumber,
        expiryDate: b.batch.expiryDate,
        availableQty: b.quantity,
        version: b.version,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const dispatchSchema = z.object({
  fromSiteId: z.string().optional(),
  toSiteId: z.string().min(1, "Destination store is required."),
  stockRequestId: z.string().optional(),
  vehicleNumber: z.string().optional(),
  driverName: z.string().optional(),
  idempotencyKey: z.string().optional(),
  items: z
    .array(
      z.object({
        medicineId: z.string().min(1),
        batchId: z.string().min(1),
        requestedQty: z.number().int().nonnegative().optional(),
        sendQty: z.number().int().positive(),
        overrideReason: z.string().optional(),
        expectedVersion: z.number().int().optional(),
      })
    )
    .min(1),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "dispatch:create" });
    const body = dispatchSchema.parse(await req.json());

    let fromSiteId = body.fromSiteId;
    if (!fromSiteId) {
      const wh = await prisma.site.findFirst({
        where: { type: SiteType.WAREHOUSE, active: true },
      });
      fromSiteId = wh?.id;
    }

    if (!fromSiteId) {
      return NextResponse.json(
        { error: { code: "WAREHOUSE_REQUIRED", message: "Warehouse site is required." } },
        { status: 400 }
      );
    }

    const result = await dispatchTransferTransaction({
      userId: user.userId,
      fromSiteId,
      toSiteId: body.toSiteId,
      stockRequestId: body.stockRequestId,
      vehicleNumber: body.vehicleNumber,
      driverName: body.driverName,
      idempotencyKey: body.idempotencyKey,
      items: body.items,
    });

    return NextResponse.json({ result }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
