import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";

export async function GET(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "stock:find" });
    const q = (req.nextUrl.searchParams.get("q") || "").trim();

    if (!q) {
      const allMeds = await prisma.medicine.findMany({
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
      return NextResponse.json({ suggestions: allMeds, medicine: null, rows: [] });
    }

    // Search by medicine name, generic name, or barcode
    const medicine = await prisma.medicine.findFirst({
      where: {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { genericName: { contains: q, mode: "insensitive" } },
          { packSizes: { some: { barcode: { equals: q, mode: "insensitive" } } } },
        ],
      },
      include: {
        packSizes: true,
      },
    });

    if (!medicine) {
      return NextResponse.json({ medicine: null, rows: [], totalInStock: 0, onVan: 0 });
    }

    const sites = await prisma.site.findMany({
      where: { active: true },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });

    // Sort Satpur warehouse first, then College Road, Nashik Road, Store 3..6
    const preferredOrder = [
      "Satpur warehouse",
      "College Road",
      "Nashik Road",
      "Store 3",
      "Store 4",
      "Store 5",
      "Store 6",
    ];
    sites.sort((a, b) => {
      const ia = preferredOrder.indexOf(a.name);
      const ib = preferredOrder.indexOf(b.name);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    const balances = await prisma.stockBalance.findMany({
      where: {
        batch: { medicineId: medicine.id },
      },
      include: {
        batch: true,
        rack: true,
      },
    });

    let totalInStock = 0;
    let onVan = 0;

    const rows = sites.map((site) => {
      const siteBalances = balances
        .filter((b) => b.siteId === site.id && b.quantity > 0)
        .sort((a, b) => a.batch.expiryDate.getTime() - b.batch.expiryDate.getTime());

      const siteTransit = balances
        .filter((b) => b.siteId === site.id)
        .reduce((sum, b) => sum + b.inTransitQty, 0);

      onVan += siteTransit;

      const totalQty = siteBalances.reduce((sum, b) => sum + b.quantity, 0);
      totalInStock += totalQty;

      const earliest = siteBalances[0];
      return {
        siteId: site.id,
        siteName: site.name,
        isCurrentUserSite: user.activeSiteId === site.id,
        quantity: totalQty,
        earliestExpiry: earliest ? earliest.batch.expiryDate.toISOString() : null,
        batchNumber: earliest ? earliest.batch.batchNumber : null,
      };
    });

    return NextResponse.json({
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
  } catch (err) {
    return handleApiError(err);
  }
}
