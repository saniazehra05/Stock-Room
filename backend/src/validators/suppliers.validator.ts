import { z } from "zod";

export const createSupplierSchema = z.object({
  name: z.string().trim().min(1),
  address: z.string().trim().min(1),
  returnWindowDays: z.number().int().nonnegative().optional(),
  active: z.boolean().optional(),
});

export const updateSupplierSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  address: z.string().trim().min(1),
  returnWindowDays: z.number().int().min(1).max(365),
});
