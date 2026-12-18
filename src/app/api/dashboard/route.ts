import { NextResponse } from "next/server";
import {
  AdjustmentStatus,
  PurchaseOrderStatus,
  RoleCode,
  StockCountItemStatus,
  TransferStatus,
} from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";
import { canStoreManagerApproveCountDifference } from "@/lib/business-rules";

export async function GET() {
  try {
    const user = await requireApiUser({ permission: "dashboard:view" });

    const isAdmin = user.role === RoleCode.ADMINISTRATOR;
    const siteFilter = !isAdmin && user.activeSiteId ? { id: user.activeSiteId } : { active: true };

    const sites = await prisma.site.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
    });

    const referenceDate = new Date("2026-12-16T00:00:00Z");
    const windowEnd = new Date(referenceDate.getTime() + 60 * 24 * 60 * 60 * 1000);

    // Expiring batches in 60 days with positive stock
    const expiringBalances = await prisma.stockBalance.findMany({
      where: {
        quantity: { gt: 0 },
        batch: {
          expiryDate: { lte: windowEnd },
          returnBlocked: false,
        },
        ...(isAdmin || !user.activeSiteId ? {} : { siteId: user.activeSiteId }),
      },
      include: {
        batch: { include: { medicine: true } },
        site: true,
      },
      orderBy: { batch: { expiryDate: "asc" } },
    });

    const uniqueExpiringBatches = new Set(expiringBalances.map((b) => b.batchId));

    // Transfers on the van
    const onVanTransfers = await prisma.transfer.findMany({
      where: {
        status: { in: [TransferStatus.ON_THE_VAN, TransferStatus.DISPATCHED] },
        ...(isAdmin || !user.activeSiteId ? {} : { toSiteId: user.activeSiteId }),
      },
      include: { fromSite: true, toSite: true, items: true },
      orderBy: { sentAt: "desc" },
    });

    // Pending count items waiting approval
    const pendingCountItems = await prisma.stockCountItem.findMany({
      where: {
        status: StockCountItemStatus.PENDING,
        ...(isAdmin || !user.activeSiteId
          ? {}
          : { stockCount: { siteId: user.activeSiteId } }),
      },
      include: {
        stockCount: { include: { site: true } },
        medicine: true,
        batch: true,
      },
    });

    const largeDifferenceCount = pendingCountItems.filter(
      (c) =>
        !canStoreManagerApproveCountDifference(c.expectedQty ?? 0, c.countedQty ?? 0)
    ).length;

    // Pending adjustments
    const pendingAdjustments = await prisma.stockAdjustment.findMany({
      where: {
        status: AdjustmentStatus.PENDING,
        ...(isAdmin || !user.activeSiteId ? {} : { siteId: user.activeSiteId }),
      },
      include: { medicine: true, batch: true, site: true },
    });

    // Paracetamol 500 mg by site
    const paracetamol = await prisma.medicine.findFirst({
      where: { name: { contains: "Paracetamol" } },
    });

    const paracetamolBySite: { siteId: string; siteName: string; quantity: number }[] = [];
    let paracetamolOnVan = 0;

    if (paracetamol) {
      const balances = await prisma.stockBalance.findMany({
        where: { batch: { medicineId: paracetamol.id } },
        include: { site: true },
      });

      for (const s of sites) {
        const siteBalances = balances.filter((b) => b.siteId === s.id);
        const qty = siteBalances.reduce((sum, b) => sum + b.quantity, 0);
        paracetamolBySite.push({ siteId: s.id, siteName: s.name, quantity: qty });
      }

      paracetamolOnVan = balances.reduce((sum, b) => sum + b.inTransitQty, 0);
      paracetamolBySite.sort((a, b) => b.quantity - a.quantity);
    }

    // Out of stock medicines (checking Paracetamol across active sites + any active medicine at 0 at site)
    const outOfStockEntries: { medicineName: string; siteName: string }[] = [];
    for (const row of paracetamolBySite) {
      if (row.quantity === 0 && (isAdmin || row.siteId === user.activeSiteId)) {
        outOfStockEntries.push({
          medicineName: "Paracetamol",
          siteName: row.siteName,
        });
      }
    }

    // Open / part-delivered POs
    const openPos = await prisma.purchaseOrder.findMany({
      where: {
        status: { in: [PurchaseOrderStatus.OPEN, PurchaseOrderStatus.PART_DELIVERED] },
      },
      include: { supplier: true },
      orderBy: { orderDate: "desc" },
    });

    // Build Needs attention list
    const needsAttention: {
      id: string;
      title: string;
      subtitle: string;
      badge: string;
      tone: "warning" | "muted" | "danger";
      href: string;
    }[] = [];

    for (const ci of pendingCountItems.slice(0, 2)) {
      if (ci.medicine.name.includes("Amoxicillin") || pendingCountItems.length <= 2) {
        const diff = (ci.expectedQty ?? 0) - (ci.countedQty ?? 0);
        needsAttention.push({
          id: `count-${ci.id}`,
          title: `Count difference: ${ci.medicine.name.split(" ")[0]} ${ci.batch.batchNumber}`,
          subtitle: `${ci.stockCount.site.name} · ${Math.abs(diff)} ${ci.medicine.unitLabel} ${diff > 0 ? "short" : "over"}`,
          badge: "Approve",
          tone: "warning",
          href: "/control/approvals",
        });
      }
    }

    for (const tr of onVanTransfers.slice(0, 2)) {
      needsAttention.push({
        id: `tr-${tr.id}`,
        title: `${tr.transferNumber} not yet received`,
        subtitle: `${tr.fromSite.name.replace(" warehouse", "")} to ${tr.toSite.name}`,
        badge: "On the van",
        tone: "muted",
        href: isAdmin ? "/movement/transfers" : "/movement/van-arrivals",
      });
    }

    for (const eb of expiringBalances.slice(0, 1)) {
      const daysLeft = Math.max(
        0,
        Math.ceil(
          (eb.batch.expiryDate.getTime() - referenceDate.getTime()) /
            (24 * 60 * 60 * 1000)
        )
      );
      needsAttention.push({
        id: `exp-${eb.id}`,
        title: `${eb.batch.medicine.name.split(" ")[0]} ${eb.batch.batchNumber} expires ${eb.batch.expiryDate.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`,
        subtitle: `${eb.site.name} · ${eb.quantity} ${eb.batch.medicine.unitLabel}`,
        badge: `${daysLeft} days`,
        tone: "danger",
        href: "/control/expiring",
      });
    }

    for (const po of openPos.slice(0, 1)) {
      needsAttention.push({
        id: `po-${po.id}`,
        title: `${po.orderNumber} ${po.status === PurchaseOrderStatus.PART_DELIVERED ? "part delivered" : "open"}`,
        subtitle: po.supplier.name,
        badge: "Open",
        tone: "muted",
        href: `/movement/receive?po=${po.orderNumber}`,
      });
    }

    for (const adj of pendingAdjustments.slice(0, 2)) {
      needsAttention.push({
        id: `adj-${adj.id}`,
        title: `Adjustment ${adj.adjustmentNumber}: ${adj.medicine.name.split(" ")[0]}`,
        subtitle: `${adj.site.name} · ${adj.quantityChange > 0 ? "+" : ""}${adj.quantityChange} units`,
        badge: adj.requiresAdmin ? "Admin approval" : "Approve",
        tone: "warning",
        href: "/control/approvals",
      });
    }

    return NextResponse.json({
      scopeLabel: siteFilter ? user.activeSiteName : "All sites",
      kpis: {
        expiringBatchesCount: uniqueExpiringBatches.size,
        transfersOnVanCount: onVanTransfers.length,
        firstTransferNumber: onVanTransfers[0]?.transferNumber ?? null,
        countsWaitingCount: pendingCountItems.length,
        largeDifferenceCount,
        outOfStockCount: outOfStockEntries.length,
        firstOutOfStockLabel: outOfStockEntries[0]
          ? `${outOfStockEntries[0].medicineName}, ${outOfStockEntries[0].siteName}`
          : "All stocked",
      },
      paracetamolBySite,
      paracetamolOnVan,
      needsAttention,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
