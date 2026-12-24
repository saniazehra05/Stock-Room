import { z } from "zod";

export const createSiteSchema = z.object({
  name: z.string().trim().min(1),
  code: z.string().trim().min(1),
  type: z.enum(["WAREHOUSE", "STORE"]),
  is24Hours: z.boolean().optional(),
  address: z.string().trim().nullable().optional(),
  rackCount: z.number().int().nonnegative().max(30).optional(),
});

export const updateSiteSchema = z.object({
  name: z.string().trim().min(1).optional(),
  code: z.string().trim().min(1).optional(),
  type: z.enum(["WAREHOUSE", "STORE"]).optional(),
  is24Hours: z.boolean().optional(),
  active: z.boolean().optional(),
  address: z.string().trim().nullable().optional(),
});
