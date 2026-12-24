import type { Request, Response } from "express";
import { checkDatabaseConnection } from "../services/health.service";

export async function getHealth(_req: Request, res: Response): Promise<void> {
  const databaseConnected = await checkDatabaseConnection();
  if (databaseConnected) {
    res.json({ ok: true, service: "stockroom-backend", database: "connected" });
    return;
  }

  res.status(503).json({
    ok: false,
    service: "stockroom-backend",
    database: "unavailable",
  });
}
