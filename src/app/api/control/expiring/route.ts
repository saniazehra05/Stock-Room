import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SupplierReturnStatus } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";
import { BUSINESS_THRESHOLDS, isExpiringWithinWindow } from "@/lib/business-rules";
import {
  confirmSupplierReturnTransaction,
  putBatchesOnReturnTransaction,
} from "@/services/stock-service";

export async function GET(req: NextRequest) {
  try {
    await requireApiUser({ permission: "expiring:view" });

    const supplierIdParam = req.nextUrl.searchParams.get("supplierId");
    const asOnDateParam = req.nextUrl.searchParams.get("asOnDate") || "2026-12-16";
    const asOnDate = new Date(asOnDateParam);

    const [suppliers, balances, returns, organization] = await Promise.all([
      prisma.supplier.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
      prisma.stockBalance.findMany({
        where: {
          quantity: { gt: 0 },
          ...(supplierIdParam ? { batch: { supplierId: supplierIdParam } } : {}),
        },
        include: {
          site: true,
          batch: {
            include: {
              medicine: true,
              supplier: true,
            },
          },
        },
        orderBy: { batch: { expiryDate: "asc" } },
      }),
      prisma.supplierReturn.findMany({
        include: {
          supplier: true,
          preparedBy: { select: { fullName: true } },
          approvedBy: { select: { fullName: true } },
          items: {
            include: {
              site: true,
              medicine: true,
              batch: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.organization.findFirst(),
    ]);

    const selectedSupplier =
      suppliers.find((s) => s.id === supplierIdParam) || suppliers[0] || null;
    const windowDays =
      selectedSupplier?.returnWindowDays ?? BUSINESS_THRESHOLDS.DEFAULT_RETURN_WINDOW_DAYS;

    const expiringRows = balances
      .filter((b) => {
        if (selectedSupplier && b.batch.supplierId && b.batch.supplierId !== selectedSupplier.id) {
          return false;
        }
        const supplierWindow =
          b.batch.supplier?.returnWindowDays ??
          BUSINESS_THRESHOLDS.DEFAULT_RETURN_WINDOW_DAYS;
        return isExpiringWithinWindow(b.batch.expiryDate, asOnDate, supplierWindow);
      })
      .map((b) => {
        const cost = Number((Number(b.batch.costPerUnit) * b.quantity).toFixed(2));
        return {
          balanceId: b.id,
          siteId: b.siteId,
          siteName: b.site.name,
          medicineId: b.batch.medicineId,
          medicineName: b.batch.medicine.name,
          batchId: b.batchId,
          batchNumber: b.batch.batchNumber,
          expiryDate: b.batch.expiryDate,
          quantity: b.quantity,
          cost,
          returnBlocked: b.batch.returnBlocked,
          supplierId: b.batch.supplierId,
          supplierName: b.batch.supplier?.name ?? "Sample Distributors",
        };
      });

    const totalCost = Number(
      expiringRows.reduce((sum, r) => sum + r.cost, 0).toFixed(2)
    );

    return NextResponse.json({
      suppliers,
      selectedSupplier,
      windowDays,
      asOnDate: asOnDateParam,
      rows: expiringRows,
      totalCost,
      returns,
      organization,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const returnActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("PUT_ON_RETURN"),
    supplierId: z.string().min(1),
    items: z
      .array(
        z.object({
          siteId: z.string().min(1),
          batchId: z.string().min(1),
        })
      )
      .min(1),
    idempotencyKey: z.string().optional(),
  }),
  z.object({
    action: z.literal("CONFIRM_RETURNED"),
    supplierReturnId: z.string().min(1),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "returns:manage" });
    const body = returnActionSchema.parse(await req.json());

    if (body.action === "PUT_ON_RETURN") {
      const created = await putBatchesOnReturnTransaction({
        userId: user.userId,
        supplierId: body.supplierId,
        items: body.items,
        idempotencyKey: body.idempotencyKey,
      });
      return NextResponse.json({ supplierReturn: created }, { status: 201 });
    } else {
      const updated = await confirmSupplierReturnTransaction({
        userId: user.userId,
        supplierReturnId: body.supplierReturnId,
      });
      return NextResponse.json({
        supplierReturn: updated,
        status: SupplierReturnStatus.CONFIRMED_RETURNED,
      });
    }
  } catch (err) {
    return handleApiError(err);
  }
}
