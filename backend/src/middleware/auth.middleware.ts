import type { RequestHandler } from "express";
import { findSessionUser, SESSION_COOKIE_NAME } from "../services/auth.service";
import { enterOrganization } from "../lib/tenant-context";
import { asyncHandler } from "./async-handler";

export const requireApiUser: RequestHandler = asyncHandler(async (req, res, next) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const user = token ? await findSessionUser(token) : null;

  if (!user) {
    res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "You were signed out. Please sign in again." },
    });
    return;
  }

  enterOrganization(user.organizationId);
  req.user = user;
  next();
});
