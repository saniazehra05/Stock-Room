import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import { RoleCode } from "@prisma/client";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { writeAuditLog } from "../lib/audit";
import { createUserSchema, toggleUserSchema } from "../validators/users.validator";

export async function list(_req: Request, res: Response): Promise<void> {
  const [users, roles, sites] = await Promise.all([
    prisma.user.findMany({
      include: { role: true, siteAssignments: { include: { site: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.site.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  res.json({
    users: users.map((user) => ({
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      roleCode: user.role.code,
      roleName: user.role.name,
      active: user.active,
      mustChangePassword: user.mustChangePassword,
      sites:
        user.role.code === RoleCode.ADMINISTRATOR
          ? ["All"]
          : user.siteAssignments.map((assignment) => assignment.site.name),
      siteIds: user.siteAssignments.map((assignment) => assignment.siteId),
    })),
    roles,
    sites,
  });
}

export async function create(req: Request, res: Response): Promise<void> {
  const admin = req.user!;
  const body = createUserSchema.parse(req.body);
  const username = body.username.toLowerCase();
  const existing = await prisma.user.findFirst({ where: { username } });
  if (existing) throw new ApiError(409, "USERNAME_EXISTS", "Username already exists.");
  if (body.roleCode !== RoleCode.ADMINISTRATOR && body.siteIds.length === 0) {
    throw new ApiError(400, "SITE_REQUIRED", "Assign at least one site.");
  }
  if (body.siteIds.length > 0) {
    const assignedSites = await prisma.site.count({
      where: { id: { in: body.siteIds }, active: true },
    });
    if (assignedSites !== new Set(body.siteIds).size) {
      throw new ApiError(400, "INVALID_SITE", "One or more assigned sites are invalid.");
    }
  }
  const role = await prisma.role.findUniqueOrThrow({ where: { code: body.roleCode } });
  const passwordHash = await bcrypt.hash(body.temporaryPassword, 10);
  const created = await prisma.user.create({
    data: {
      username,
      fullName: body.fullName,
      passwordHash,
      roleId: role.id,
      active: true,
      mustChangePassword: true,
      siteAssignments:
        body.roleCode === RoleCode.ADMINISTRATOR
          ? undefined
          : { create: body.siteIds.map((siteId) => ({ siteId })) },
    },
  });
  await writeAuditLog(prisma, {
    userId: admin.userId,
    action: "CREATE_USER",
    entityType: "User",
    entityId: created.id,
    details: {
      username,
      fullName: created.fullName,
      role: body.roleCode,
      siteIds: body.siteIds,
    },
  });
  res.status(201).json({ userId: created.id, username: created.username });
}

export async function setActive(req: Request, res: Response): Promise<void> {
  const userId = typeof req.params.id === "string" ? req.params.id : "";
  if (!userId) throw new ApiError(400, "VALIDATION_ERROR", "User ID is required.");
  const { active } = toggleUserSchema.parse(req.body);
  const admin = req.user!;
  if (userId === admin.userId && !active) {
    throw new ApiError(
      400,
      "CANNOT_DISABLE_SELF",
      "You cannot switch off your own active administrator account."
    );
  }
  const target = await prisma.user.findFirst({ where: { id: userId } });
  if (!target) throw new ApiError(404, "NOT_FOUND", "User not found.");
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { active } });
    if (!active) await tx.session.deleteMany({ where: { userId } });
    await writeAuditLog(tx, {
      userId: admin.userId,
      action: active ? "ACTIVATE_USER" : "DEACTIVATE_USER",
      entityType: "User",
      entityId: userId,
      details: { username: target.username, active },
    });
  });
  res.json({ ok: true, active });
}
