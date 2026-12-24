import { z } from "zod";
import { ScheduleType } from "@prisma/client";

export const createMedicineSchema = z.object({
  name: z.string().trim().min(1),
  genericName: z.string().trim().nullable().optional(),
  manufacturer: z.string().trim().nullable().optional(),
  form: z.string().trim().min(1),
  strength: z.string().trim().min(1),
  unitLabel: z.string().trim().optional(),
  hsnCode: z.string().trim().nullable().optional(),
  schedule: z.enum(["NONE", "H"]).default("NONE"),
  unitCost: z.number().nonnegative().default(0),
  packSizes: z.array(z.object({
    packName: z.string().trim().min(1),
    unitsInPack: z.number().int().positive(),
    barcode: z.string().trim().nullable().optional(),
    defaultCostPerPack: z.number().nonnegative().optional(),
  })).min(1),
});

const packSizeSchema = z.object({
  id: z.string().optional(),
  packName: z.string().trim().min(1),
  unitsInPack: z.number().int().positive(),
  barcode: z.string().trim().nullable().optional(),
  defaultCostPerPack: z.number().nonnegative().optional(),
});

export const updateMedicineSchema = z.object({
  name: z.string().trim().min(1).optional(),
  genericName: z.string().trim().nullable().optional(),
  manufacturer: z.string().trim().nullable().optional(),
  form: z.string().trim().min(1).optional(),
  strength: z.string().trim().min(1).optional(),
  hsnCode: z.string().trim().nullable().optional(),
  schedule: z.nativeEnum(ScheduleType).optional(),
  active: z.boolean().optional(),
  packSizes: z.array(packSizeSchema).optional(),
});
