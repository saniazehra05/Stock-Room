import { RoleCode } from "@prisma/client";
import { z } from "zod";

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required."),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters.")
    .regex(/^[a-zA-Z0-9._-]+$/, "Username may contain only letters, numbers, dot, underscore, or hyphen."),
  roleCode: z.nativeEnum(RoleCode),
  siteIds: z
    .array(z.string().trim().min(1))
    .refine((siteIds) => new Set(siteIds).size === siteIds.length, "Duplicate site assignment.")
    .default([]),
  temporaryPassword: z.string().min(6, "Temporary password must be at least 6 characters."),
});

export const toggleUserSchema = z.object({ active: z.boolean() });
