import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { RoleCode } from "@prisma/client";
import { prisma } from "./prisma";
import { BUSINESS_THRESHOLDS } from "./business-rules";
import { hasPermission, Permission } from "./rbac";
import { enterOrganization } from "./tenant-context";

export const SESSION_COOKIE_NAME = "stockroom_session";

export interface SessionUser {
  sessionId: string;
  organizationId: string;
  userId: string;
  username: string;
  fullName: string;
  role: RoleCode;
  roleName: string;
  active: boolean;
  mustChangePassword: boolean;
  activeSiteId: string | null;
  activeSiteName: string;
  assignedSites: { id: string; name: string; code: string; type: "WAREHOUSE" | "STORE"; active: boolean }[];
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashToken(token: string): string {
  const secret = process.env.SESSION_SECRET || "stockroom-dev-secret";
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

export async function getClientIp(): Promise<string> {
  try {
    const h = await headers();
    const forwarded = h.get("x-forwarded-for");
    if (forwarded) return forwarded.split(",")[0].trim();
    return h.get("x-real-ip") || "127.0.0.1";
  } catch {
    return "127.0.0.1";
  }
}

export async function checkLoginRateLimit(
  username: string,
  ipAddress: string,
  organizationId: string
): Promise<boolean> {
  const since = new Date(
    Date.now() - BUSINESS_THRESHOLDS.LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000
  );
  const failedCount = await prisma.loginAttempt.count({
    where: {
      organizationId,
      success: false,
      createdAt: { gte: since },
      OR: [{ username: username.toLowerCase() }, { ipAddress }],
    },
  });
  return failedCount < BUSINESS_THRESHOLDS.LOGIN_RATE_LIMIT_MAX_ATTEMPTS;
}

export async function recordLoginAttempt(
  username: string,
  ipAddress: string,
  success: boolean,
  organizationId: string
): Promise<void> {
  await prisma.loginAttempt.create({
    data: {
      organizationId,
      username: username.toLowerCase(),
      ipAddress,
      success,
    },
  });
}

export async function createSession(
  userId: string,
  activeSiteId: string | null,
  organizationId: string
): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(
    Date.now() + BUSINESS_THRESHOLDS.SESSION_TTL_HOURS * 60 * 60 * 1000
  );

  await prisma.session.create({
    data: {
      organizationId,
      tokenHash,
      userId,
      activeSiteId,
      expiresAt,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return { token, expiresAt };
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (raw) {
    await prisma.session.deleteMany({
      where: { tokenHash: hashToken(raw) },
    });
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: {
      activeSite: true,
      user: {
        include: {
          role: true,
          siteAssignments: {
            include: { site: true },
          },
        },
      },
    },
  });

  if (!session) return null;
  enterOrganization(session.organizationId);
  enterOrganization(session.organizationId);

  if (session.expiresAt < new Date() || !session.user.active) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  let assignedSites = session.user.siteAssignments
    .map((a) => a.site)
    .filter((s) => s.active)
    .map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      type: s.type,
      active: s.active,
    }));

  if (session.user.role.code === RoleCode.ADMINISTRATOR) {
    const allSites = await prisma.site.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
    });
    assignedSites = allSites.map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      type: s.type,
      active: s.active,
    }));
  }

  const activeSite =
    session.activeSite && session.activeSite.active
      ? session.activeSite
      : session.user.role.code === RoleCode.ADMINISTRATOR
      ? null
      : assignedSites[0] ?? null;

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
    activeSiteId: activeSite?.id ?? null,
    activeSiteName:
      session.user.role.code === RoleCode.ADMINISTRATOR && !activeSite
        ? "All sites"
        : activeSite?.name ?? "All sites",
    assignedSites,
  };
}

export async function requireApiUser(options?: {
  permission?: Permission;
  siteId?: string;
  allowPendingPassword?: boolean;
}): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new ApiError(401, "UNAUTHORIZED", "You were signed out. Please sign in again.");
  }
  if (user.mustChangePassword && !options?.allowPendingPassword) {
    throw new ApiError(
      403,
      "PASSWORD_CHANGE_REQUIRED",
      "You must set a new password before continuing."
    );
  }
  if (options?.permission && !hasPermission(user.role, options.permission)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Your role or site does not allow it. Ask your store manager."
    );
  }
  if (options?.siteId && user.role !== RoleCode.ADMINISTRATOR) {
    const allowed = user.assignedSites.some((s) => s.id === options.siteId);
    if (!allowed) {
      throw new ApiError(
        403,
        "SITE_FORBIDDEN",
        "Your role or site does not allow it. Ask your store manager."
      );
    }
  }
  return user;
}

export function canUserAccessSite(user: SessionUser, siteId: string): boolean {
  if (user.role === RoleCode.ADMINISTRATOR) return true;
  return user.assignedSites.some((s) => s.id === siteId);
}
