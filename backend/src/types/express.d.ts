import "express";
import type { RoleCode } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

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
  assignedSites: Array<{
    id: string;
    name: string;
    code: string;
    type: "WAREHOUSE" | "STORE";
    active: boolean;
  }>;
}
