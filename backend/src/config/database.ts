import { PrismaClient } from "@prisma/client";
import { tenantPrismaExtension } from "../lib/tenant-prisma-extension";

const globalForPrisma = globalThis as typeof globalThis & {
  __stockroomPrisma?: PrismaClient;
};

export const basePrisma =
  globalForPrisma.__stockroomPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__stockroomPrisma = basePrisma;
}

export const prisma = basePrisma.$extends(tenantPrismaExtension);

export type PrismaTransactionClient = Omit<
  typeof prisma,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;
