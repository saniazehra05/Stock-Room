import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { RoleCode } from "@prisma/client";
import { hashPassword, requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    await requireApiUser({ permission: "users:manage" });

    const [users, roles, sites] = await Promise.all([
      prisma.user.findMany({
        include: {
          role: true,
          siteAssignments: { include: { site: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.role.findMany({ orderBy: { name: "asc" } }),
      prisma.site.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    ]);

    return NextResponse.json({
      users: users.map((u) => ({
        id: u.id,
        username: u.username,
        fullName: u.fullName,
        roleCode: u.role.code,
        roleName: u.role.name,
        active: u.active,
        mustChangePassword: u.mustChangePassword,
        sites:
          u.role.code === RoleCode.ADMINISTRATOR
            ? ["All"]
            : u.siteAssignments.map((sa) => sa.site.name),
        siteIds: u.siteAssignments.map((sa) => sa.siteId),
      })),
      roles,
      sites,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required."),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters.")
    .regex(/^[a-zA-Z0-9._-]+$/, "Username may contain only letters, numbers, dot, underscore, or hyphen."),
  roleCode: z.nativeEnum(RoleCode),
  siteIds: z.array(z.string()).default([]),
  temporaryPassword: z.string().min(6, "Temporary password must be at least 6 characters."),
});

export async function POST(req: NextRequest) {
  try {
    const admin = await requireApiUser({ permission: "users:manage" });
    const data = createUserSchema.parse(await req.json());

    const existing = await prisma.user.findUnique({
      where: { username: data.username.toLowerCase() },
    });
    if (existing) {
      return NextResponse.json(
        { error: { code: "USERNAME_EXISTS", message: "Username already exists." } },
        { status: 409 }
      );
    }

    if (data.roleCode !== RoleCode.ADMINISTRATOR && data.siteIds.length === 0) {
      return NextResponse.json(
        { error: { code: "SITE_REQUIRED", message: "Assign at least one site." } },
        { status: 400 }
      );
    }

    const role = await prisma.role.findUniqueOrThrow({
      where: { code: data.roleCode },
    });

    const passwordHash = await hashPassword(data.temporaryPassword);

    const created = await prisma.user.create({
      data: {
        username: data.username.toLowerCase(),
        fullName: data.fullName,
        passwordHash,
        roleId: role.id,
        active: true,
        mustChangePassword: true,
        siteAssignments:
          data.roleCode === RoleCode.ADMINISTRATOR
            ? undefined
            : {
                create: data.siteIds.map((siteId) => ({ siteId })),
              },
      },
    });

    await writeAuditLog(prisma, {
      userId: admin.userId,
      action: "CREATE_USER",
      entityType: "User",
      entityId: created.id,
      details: {
        username: created.username,
        fullName: created.fullName,
        role: data.roleCode,
        siteIds: data.siteIds,
      },
    });

    return NextResponse.json({ userId: created.id, username: created.username }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
