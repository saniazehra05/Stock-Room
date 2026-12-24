import { prisma } from "../config/database";

export async function listSuppliers() {
  return prisma.supplier.findMany({ orderBy: { name: "asc" } });
}

export async function createSupplier(data: {
  name: string;
  address: string;
  returnWindowDays?: number;
  active?: boolean;
}) {
  return prisma.supplier.create({
    data: {
      name: data.name,
      address: data.address,
      returnWindowDays: data.returnWindowDays ?? 60,
      active: data.active ?? true,
    },
  });
}

export async function updateSupplier(data: {
  id: string;
  name: string;
  address: string;
  returnWindowDays: number;
}) {
  return prisma.supplier.update({
    where: { id: data.id },
    data: {
      name: data.name,
      address: data.address,
      returnWindowDays: data.returnWindowDays,
    },
  });
}
