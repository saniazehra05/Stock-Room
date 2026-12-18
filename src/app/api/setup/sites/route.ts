import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SiteType } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    await requireApiUser({ permission: "sites:manage" });
    const sites = await prisma.site.findMany({
      include: {
        racks: { orderBy: { code: "asc" } },
        _count: { select: { stockMovements: true } },
      },
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });

    return NextResponse.json({
      sites: sites.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        type: s.type,
        is24Hours: s.is24Hours,
        active: s.active,
        address: s.address,
        rackCount: s.racks.length,
        racks: s.racks,
        movementsCount: s._count.stockMovements,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const createActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ADD_SITE"),
    name: z.string().trim().min(2),
    code: z.string().trim().min(2),
    type: z.nativeEnum(SiteType),
    is24Hours: z.boolean().default(false),
    address: z.string().trim().optional(),
    initialRacks: z.number().int().min(1).max(30).default(4),
  }),
  z.object({
    action: z.literal("ADD_RACK"),
    siteId: z.string().min(1),
    code: z.string().trim().min(1),
    name: z.string().trim().min(1),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const admin = await requireApiUser({ permission: "sites:manage" });
    const body = createActionSchema.parse(await req.json());

    if (body.action === "ADD_SITE") {
      const site = await prisma.site.create({
        data: {
          name: body.name,
          code: body.code.toUpperCase(),
          type: body.type,
          is24Hours: body.is24Hours,
          address: body.address || null,
          active: true,
          racks: {
            create: Array.from({ length: body.initialRacks }, (_, idx) => ({
              code: `R${idx + 1}`,
              name: `Rack R${idx + 1}`,
              active: true,
            })),
          },
        },
        include: { racks: true },
      });

      await writeAuditLog(prisma, {
        userId: admin.userId,
        siteId: site.id,
        action: "CREATE_SITE",
        entityType: "Site",
        entityId: site.id,
        details: { name: site.name, code: site.code, racks: body.initialRacks },
      });

      return NextResponse.json({ site }, { status: 201 });
    } else {
      const rack = await prisma.rack.create({
        data: {
          siteId: body.siteId,
          code: body.code.toUpperCase(),
          name: body.name,
          active: true,
        },
      });

      await writeAuditLog(prisma, {
        userId: admin.userId,
        siteId: body.siteId,
        action: "ADD_RACK",
        entityType: "Rack",
        entityId: rack.id,
        details: { code: rack.code, name: rack.name },
      });

      return NextResponse.json({ rack }, { status: 201 });
    }
  } catch (err) {
    return handleApiError(err);
  }
}

const updateSiteSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).optional(),
  type: z.nativeEnum(SiteType).optional(),
  is24Hours: z.boolean().optional(),
  address: z.string().trim().nullable().optional(),
  active: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireApiUser({ permission: "sites:manage" });
    const data = updateSiteSchema.parse(await req.json());

    const updated = await prisma.site.update({
      where: { id: data.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.is24Hours !== undefined ? { is24Hours: data.is24Hours } : {}),
        ...(data.address !== undefined ? { address: data.address } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
      },
    });

    await writeAuditLog(prisma, {
      userId: admin.userId,
      siteId: updated.id,
      action: data.active === false ? "DEACTIVATE_SITE" : "UPDATE_SITE",
      entityType: "Site",
      entityId: updated.id,
      details: { name: updated.name, active: updated.active },
    });

    return NextResponse.json({ site: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
