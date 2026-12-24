import { prisma } from "../config/database";
import type { SessionUser } from "../types/express";

export async function getDashboardSummary(user: SessionUser) {
  const [activeSites, medicineCount] = await Promise.all([
    prisma.site.count({ where: { active: true } }),
    prisma.medicine.count(),
  ]);

  return {
    scopeLabel: user.activeSiteName,
    kpis: {
      expiringBatchesCount: 0,
      transfersOnVanCount: 0,
      firstTransferNumber: null,
      countsWaitingCount: 0,
      largeDifferenceCount: 0,
      outOfStockCount: 0,
      firstOutOfStockLabel: "All stocked",
    },
    paracetamolBySite: [],
    paracetamolOnVan: 0,
    needsAttention: [],
    activeSites,
    medicineCount,
  };
}
