import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../config/database";
import { enterOrganization } from "../lib/tenant-context";

export const SESSION_COOKIE_NAME = "stockroom_session";
const SESSION_TTL_HOURS = 8;

export function hashToken(token: string): string {
  return crypto
    .createHmac("sha256", process.env.SESSION_SECRET || "stockroom-dev-secret")
    .update(token)
    .digest("hex");
}

export async function findOrganizationByCode(code: string) {
  return prisma.organization.findUnique({ where: { code: code.toLowerCase() } });
}

export async function authenticateUser(
  organizationCode: string,
  username: string,
  password: string
) {
  const organization = await findOrganizationByCode(organizationCode);
  if (!organization) return null;

  enterOrganization(organization.id);
  const user = await prisma.user.findFirst({
    where: { organizationId: organization.id, username: username.toLowerCase() },
    include: { role: true, siteAssignments: { include: { site: true } } },
  });

  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
    return null;
  }

  const activeSites = user.siteAssignments
    .map((assignment) => assignment.site)
    .filter((site) => site.active);
  const activeSiteId =
    user.role.code === "ADMINISTRATOR" ? null : activeSites[0]?.id ?? null;
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.session.create({
      data: {
        tokenHash: hashToken(token),
        organizationId: organization.id,
        userId: user.id,
        activeSiteId,
        expiresAt,
      },
    });
  });

  return { user, token, expiresAt, organizationId: organization.id };
}

export async function findSessionUser(token: string) {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        include: {
          role: true,
          siteAssignments: { include: { site: true } },
        },
      },
      activeSite: true,
    },
  });

  if (!session || session.expiresAt <= new Date() || !session.user.active) return null;
  enterOrganization(session.organizationId);

  const activeSites =
    session.user.role.code === "ADMINISTRATOR"
      ? await prisma.site.findMany({ where: { active: true }, orderBy: { name: "asc" } })
      : session.user.siteAssignments.map((assignment) => assignment.site).filter((site) => site.active);

  return {
    sessionId: session.id,
    organizationId: session.organizationId,
    userId: session.user.id,
    username: session.user.username,
    fullName: session.user.fullName,
    role: session.user.role.code,
    roleName: session.user.role.name,
    active: session.user.active,
    mustChangePassword: session.user.mustChangePassword,
    activeSiteId: session.activeSiteId,
    activeSiteName: session.activeSite?.name || "All sites",
    assignedSites: activeSites.map((site) => ({
        id: site.id,
        name: site.name,
        code: site.code,
        type: site.type,
        active: site.active,
      })),
  };
}

export async function deleteSession(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function changeUserPassword(userId: string, password: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash: await bcrypt.hash(password, 10),
      mustChangePassword: false,
    },
  });
}

export async function registerStoreStaff(
  username: string,
  fullName: string,
  password: string
): Promise<void> {
  const role = await prisma.role.findUnique({ where: { code: "STORE_STAFF" } });
  if (!role) {
    const error = new Error("Database roles have not been seeded.");
    error.name = "SetupRequiredError";
    throw error;
  }

  await prisma.user.create({
    data: {
      username: username.toLowerCase(),
      fullName,
      passwordHash: await bcrypt.hash(password, 10),
      roleId: role.id,
      mustChangePassword: false,
    },
  });
}

export async function usernameExists(username: string, organizationId: string): Promise<boolean> {
  const user = await prisma.user.findFirst({
    where: { username: username.toLowerCase(), organizationId },
    select: { id: true },
  });
  return user !== null;
}

export async function setActiveSite(sessionId: string, siteId: string | null): Promise<void> {
  await prisma.session.update({ where: { id: sessionId }, data: { activeSiteId: siteId } });
}
