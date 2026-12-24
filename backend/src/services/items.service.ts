import { prisma } from "../config/database";

export async function listMedicines(query: string) {
  return prisma.medicine.findMany({
    where: query
      ? {
          OR: [
            { name: { contains: query, mode: "insensitive" } },
            { genericName: { contains: query, mode: "insensitive" } },
            { packSizes: { some: { barcode: { contains: query, mode: "insensitive" } } } },
          ],
        }
      : undefined,
    include: { packSizes: { orderBy: { unitsInPack: "asc" } } },
    orderBy: { name: "asc" },
  });
}

export async function createMedicine(data: {
  name: string;
  genericName?: string | null;
  manufacturer?: string | null;
  form: string;
  strength: string;
  unitLabel?: string;
  hsnCode?: string | null;
  schedule: "NONE" | "H";
  unitCost: number;
  packSizes: Array<{
    packName: string;
    unitsInPack: number;
    barcode?: string | null;
    defaultCostPerPack?: number;
  }>;
}) {
  return prisma.medicine.create({
    data: {
      name: data.name,
      genericName: data.genericName || null,
      manufacturer: data.manufacturer || null,
      form: data.form,
      strength: data.strength,
      unitLabel: data.unitLabel || `${data.form.toLowerCase()}s`,
      hsnCode: data.hsnCode || null,
      schedule: data.schedule,
      unitCost: data.unitCost,
      packSizes: {
        create: data.packSizes.map((pack) => ({
          packName: pack.packName,
          unitsInPack: pack.unitsInPack,
          barcode: pack.barcode || null,
          defaultCostPerPack: pack.defaultCostPerPack ?? 0,
        })),
      },
    },
    include: { packSizes: true },
  });
}
