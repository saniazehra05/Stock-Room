import { prisma } from "../config/database";
import { findOrganizationByCode } from "./auth.service";
import { runWithOrganization } from "../lib/tenant-context";

export async function listPublicStoreSites(organizationCode: string) {
  const organization = await findOrganizationByCode(organizationCode);
  if (!organization) return null;

  return runWithOrganization(organization.id, () =>
    prisma.site.findMany({
      where: { active: true, type: "STORE" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    })
  );
}

export async function listSites() {
  return prisma.site.findMany({
    include: { racks: { orderBy: { code: "asc" } } },
    orderBy: { name: "asc" },
  });
}

export async function createSite(data: {
  name: string;
  code: string;
  type: "WAREHOUSE" | "STORE";
  is24Hours?: boolean;
  address?: string | null;
  rackCount?: number;
}) {
  return prisma.site.create({
    data: {
      name: data.name,
      code: data.code,
      type: data.type,
      is24Hours: data.is24Hours ?? false,
      address: data.address || null,
      racks: {
        create: Array.from({ length: data.rackCount ?? 0 }, (_, index) => ({
          code: `R${index + 1}`,
          name: `Rack R${index + 1}`,
          active: true,
        })),
      },
    },
    include: { racks: true },
  });
}

export async function updateSite(
  id: string,
  data: {
    name?: string;
    code?: string;
    type?: "WAREHOUSE" | "STORE";
    is24Hours?: boolean;
    active?: boolean;
    address?: string | null;
  }
) {
  return prisma.site.update({ where: { id }, data, include: { racks: true } });
}
