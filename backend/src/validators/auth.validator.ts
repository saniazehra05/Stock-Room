import { z } from "zod";

export const loginSchema = z.object({
  organizationCode: z.string().trim().min(1, "Company code is required."),
  username: z.string().trim().min(1, "Username is required."),
  password: z.string().min(1, "Password is required."),
});

export const switchSiteSchema = z.object({
  siteId: z.string().nullable(),
});

export const organizationCodeSchema = z.object({
  code: z.string().trim().min(1),
});

export const changePasswordSchema = z.object({
  password: z.string().min(8),
});

export const signupSchema = z.object({
  organizationCode: z.string().trim().min(1, "Company code is required."),
  username: z.string().trim().min(1),
  fullName: z.string().trim().min(1),
  password: z.string().min(8),
});
