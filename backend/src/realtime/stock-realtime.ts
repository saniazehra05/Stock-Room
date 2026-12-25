import type { RequestHandler } from "express";
import type { Server as SocketIOServer } from "socket.io";
import { findSessionUser, SESSION_COOKIE_NAME } from "../services/auth.service";

const organizationRoom = (organizationId: string) => `organization:${organizationId}`;
const stockWritePaths = new Set([
  "/api/movement/receive",
  "/api/movement/dispatch",
  "/api/movement/transfers",
  "/api/movement/van-arrivals",
  "/api/movement/issue",
  "/api/control/count",
  "/api/control/approvals",
  "/api/control/adjust",
  "/api/control/expiring",
  "/api/stock/card",
  "/api/setup/import",
  "/api/v1/receipts",
  "/api/v1/transfers",
  "/api/v1/issues",
  "/api/v1/counts",
  "/api/v1/stock/card",
  "/api/v1/reports/returns",
]);

let socketServer: SocketIOServer | undefined;

function getSessionToken(cookieHeader: string | undefined): string | undefined {
  const prefix = `${SESSION_COOKIE_NAME}=`;
  return cookieHeader
    ?.split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length);
}

export function attachStockRealtime(server: SocketIOServer): void {
  socketServer = server;
  server.use(async (socket, next) => {
    const token = getSessionToken(socket.handshake.headers.cookie);
    if (!token) {
      next(new Error("unauthorized"));
      return;
    }

    try {
      const user = await findSessionUser(token);
      if (!user) {
        next(new Error("unauthorized"));
        return;
      }

      await socket.join(organizationRoom(user.organizationId));
      next();
    } catch (error) {
      console.error("Socket.IO authentication failed.", error);
      next(new Error("authentication_error"));
    }
  });
}

export function notifyOrganizationStockChanged(organizationId: string): void {
  socketServer?.to(organizationRoom(organizationId)).emit("stock:changed");
}

function isStockWritePath(path: string): boolean {
  return (
    stockWritePaths.has(path) ||
    /^\/api\/movement\/transfers\/[^/]+\/receive$/.test(path) ||
    /^\/api\/control\/count\/[^/]+\/approve$/.test(path) ||
    /^\/api\/v1\/transfers\/[^/]+\/receive$/.test(path) ||
    /^\/api\/v1\/counts\/[^/]+\/approve$/.test(path)
  );
}

export const notifyStockChangesAfterCommit: RequestHandler = (req, res, next) => {
  res.once("finish", () => {
    if (req.method !== "POST" || res.statusCode < 200 || res.statusCode >= 300) {
      return;
    }

    const organizationId = req.user?.organizationId;
    if (organizationId && isStockWritePath(req.path)) {
      notifyOrganizationStockChanged(organizationId);
    }
  });
  next();
};
