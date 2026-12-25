import { cookies } from "next/headers";
import type { RoleCode } from "@prisma/client";
import { getBackendApiUrl } from "./api-proxy";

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
  assignedSites: {
    id: string;
    name: string;
    code: string;
    type: "WAREHOUSE" | "STORE";
    active: boolean;
  }[];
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

export async function getSessionUser(): Promise<SessionUser | null> {
  const raw = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;

  const response = await fetch(getBackendApiUrl("/api/auth/me"), {
    headers: { cookie: `${SESSION_COOKIE_NAME}=${raw}` },
    cache: "no-store",
  });
  if (response.status === 401) return null;
  if (!response.ok) {
    throw new Error(`Backend session lookup failed (${response.status}).`);
  }

  const payload = (await response.json()) as { user?: SessionUser } | null;
  if (!payload?.user) {
    throw new Error("Backend session lookup returned an invalid response.");
  }
  return payload.user;
}

export function canUserAccessSite(user: SessionUser, siteId: string): boolean {
  if (user.role === "ADMINISTRATOR") return true;
  return user.assignedSites.some((site) => site.id === siteId);
}
