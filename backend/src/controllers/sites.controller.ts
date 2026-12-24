import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/database";
import { ApiError } from "../errors/api-error";
import { createSite, listSites, updateSite } from "../services/sites.service";
import { createSiteSchema, updateSiteSchema } from "../validators/sites.validator";

export async function list(_req: Request, res: Response): Promise<void> {
  res.json({ sites: await listSites() });
}

export async function create(req: Request, res: Response): Promise<void> {
  const action = z.enum(["ADD_SITE", "ADD_RACK"]).optional().parse(req.body.action);
  if (action === "ADD_RACK") {
    const body = z.object({
      siteId: z.string().trim().min(1),
      code: z.string().trim().min(1),
      name: z.string().trim().min(1),
    }).parse(req.body);
    const site = await prisma.site.findFirst({ where: { id: body.siteId, active: true } });
    if (!site) throw new ApiError(404, "NOT_FOUND", "Site not found.");
    const rack = await prisma.rack.create({
      data: { siteId: site.id, code: body.code, name: body.name, active: true },
    });
    res.status(201).json({ rack });
    return;
  }
  const data = createSiteSchema.parse({
    ...req.body,
    rackCount: req.body.initialRacks ?? req.body.rackCount,
  });
  const site = await createSite(data);
  res.status(201).json({ site });
}

export async function update(req: Request, res: Response): Promise<void> {
  const id = typeof req.params.id === "string" ? req.params.id : req.body.id;
  if (typeof id !== "string" || !id.trim()) {
    throw new ApiError(400, "VALIDATION_ERROR", "Site ID is required.");
  }
  const site = await updateSite(id, updateSiteSchema.parse(req.body));
  res.json({ site });
}
