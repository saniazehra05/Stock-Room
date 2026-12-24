import type { Request, Response } from "express";
import {
  authenticateUser,
  changeUserPassword,
  deleteSession,
  findOrganizationByCode,
  findSessionUser,
  registerStoreStaff,
  SESSION_COOKIE_NAME,
  setActiveSite,
  usernameExists,
} from "../services/auth.service";
import { listPublicStoreSites } from "../services/sites.service";
import { enterOrganization } from "../lib/tenant-context";
import {
  changePasswordSchema,
  loginSchema,
  organizationCodeSchema,
  signupSchema,
  switchSiteSchema,
} from "../validators/auth.validator";

export async function login(req: Request, res: Response): Promise<void> {
  const body = loginSchema.parse(req.body);

  const result = await authenticateUser(
    body.organizationCode,
    body.username,
    body.password
  );
  if (!result) {
    res.status(401).json({
      error: { code: "INVALID_CREDENTIALS", message: "Wrong company code, username, or password." },
    });
    return;
  }

  res.cookie(SESSION_COOKIE_NAME, result.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: result.expiresAt,
  });
  res.json({
    user: {
      id: result.user.id,
      username: result.user.username,
      fullName: result.user.fullName,
      role: result.user.role.code,
      mustChangePassword: result.user.mustChangePassword,
    },
    redirectTo: result.user.mustChangePassword ? "/set-password" : "/dashboard",
  });
}

export async function getCurrentUser(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const user = token ? await findSessionUser(token) : null;
  if (!user) {
    res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "You were signed out. Please sign in again." },
    });
    return;
  }
  res.json({ user });
}

export async function switchActiveSite(req: Request, res: Response): Promise<void> {
  const { siteId } = switchSiteSchema.parse(req.body);
  const user = req.user!;

  if (siteId === null && user.role !== "ADMINISTRATOR") {
    res.status(403).json({
      error: { code: "FORBIDDEN", message: "Only administrators can view all sites." },
    });
    return;
  }

  if (siteId !== null && !user.assignedSites.some((site) => site.id === siteId)) {
    res.status(403).json({
      error: { code: "FORBIDDEN", message: "You do not have access to this site." },
    });
    return;
  }

  await setActiveSite(user.sessionId, siteId);
  res.json({ ok: true, activeSiteId: siteId });
}

export async function logout(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (token) await deleteSession(token);
  res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
  res.json({ ok: true });
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const body = changePasswordSchema.parse(req.body);
  await changeUserPassword(req.user!.userId, body.password);
  res.json({ redirectTo: "/dashboard" });
}

export async function signup(req: Request, res: Response): Promise<void> {
  const body = signupSchema.parse(req.body);
  const organization = await findOrganizationByCode(body.organizationCode);
  if (!organization) {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Company code was not found." },
    });
    return;
  }
  enterOrganization(organization.id);

  if (await usernameExists(body.username, organization.id)) {
    res.status(409).json({
      error: { code: "USERNAME_EXISTS", message: "This username is already in use." },
    });
    return;
  }

  await registerStoreStaff(body.username, body.fullName, body.password);
  res.status(201).json({ redirectTo: "/login" });
}

export async function getOrganizationSites(req: Request, res: Response): Promise<void> {
  const { code } = organizationCodeSchema.parse(req.query);
  const sites = await listPublicStoreSites(code);
  if (!sites) {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Company code was not found." },
    });
    return;
  }
  res.json({ sites });
}
