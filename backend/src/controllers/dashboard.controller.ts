import type { Request, Response } from "express";
import { getDashboardSummary } from "../services/dashboard.service";

export async function getSummary(req: Request, res: Response): Promise<void> {
  res.json(await getDashboardSummary(req.user!));
}
