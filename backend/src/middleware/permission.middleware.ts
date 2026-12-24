import { RoleCode } from "@prisma/client";
import type { RequestHandler } from "express";
import { ApiError } from "../errors/api-error";

type Permission =
  | "dashboard:view"
  | "stock:find"
  | "stock:card:view"
  | "stock:card:reverse"
  | "items:view"
  | "items:manage"
  | "po:view"
  | "po:create"
  | "delivery:receive"
  | "dispatch:create"
  | "transfers:view"
  | "requests:create"
  | "requests:view"
  | "van:receive"
  | "issue:standard"
  | "issue:schedule_h"
  | "issue:override_batch"
  | "count:submit"
  | "count:approve"
  | "adjust:create"
  | "adjust:approve_small"
  | "adjust:approve_large"
  | "expiring:view"
  | "returns:manage"
  | "schedule_h:view"
  | "users:manage"
  | "sites:manage"
  | "suppliers:manage"
  | "import:manage";

const permissions: Record<RoleCode, Permission[]> = {
  ADMINISTRATOR: [
    "dashboard:view", "stock:find", "stock:card:view", "stock:card:reverse",
    "items:view", "items:manage", "po:view", "po:create", "delivery:receive",
    "dispatch:create", "transfers:view", "requests:view", "count:submit",
    "count:approve", "adjust:create", "adjust:approve_small", "adjust:approve_large",
    "expiring:view", "returns:manage", "schedule_h:view", "users:manage",
    "sites:manage", "suppliers:manage", "import:manage",
  ],
  WAREHOUSE_MANAGER: [
    "dashboard:view", "stock:find", "stock:card:view", "stock:card:reverse",
    "items:view", "po:view", "po:create", "delivery:receive", "dispatch:create",
    "transfers:view", "requests:view", "count:submit", "count:approve",
    "adjust:create", "adjust:approve_small", "expiring:view", "returns:manage",
  ],
  STORE_MANAGER: [
    "dashboard:view", "stock:find", "stock:card:view", "stock:card:reverse",
    "requests:create", "requests:view", "van:receive", "transfers:view",
    "count:submit", "count:approve", "adjust:create", "adjust:approve_small",
  ],
  PHARMACIST: [
    "stock:find", "stock:card:view", "issue:standard", "issue:schedule_h",
    "issue:override_batch", "count:submit", "schedule_h:view",
  ],
  STORE_STAFF: ["stock:find", "issue:standard", "requests:create", "requests:view", "count:submit"],
};

export function requirePermission(permission: Permission): RequestHandler {
  return (req, _res, next) => {
    const role = req.user?.role as RoleCode | undefined;
    if (!role || !permissions[role]?.includes(permission)) {
      next(new ApiError(403, "FORBIDDEN", "Your role does not allow this action."));
      return;
    }
    if (req.user?.mustChangePassword) {
      next(new ApiError(403, "PASSWORD_CHANGE_REQUIRED", "Change your password before continuing."));
      return;
    }
    next();
  };
}

export function requireSiteAccess(siteId: string | undefined, user: NonNullable<Express.Request["user"]>) {
  if (!siteId) throw new ApiError(400, "SITE_REQUIRED", "Site is required.");
  if (user.role !== "ADMINISTRATOR" && !user.assignedSites.some((site) => site.id === siteId)) {
    throw new ApiError(404, "NOT_FOUND", "Resource not found.");
  }
}
