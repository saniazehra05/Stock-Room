import { Prisma } from "@prisma/client";
import { prisma, type PrismaTransactionClient } from "../config/database";

export async function writeAuditLog(
  tx: PrismaTransactionClient | typeof prisma,
  params: {
    userId?: string | null;
    siteId?: string | null;
    action: string;
    entityType: string;
    entityId: string;
    details: Record<string, unknown>;
  }
) {
  return tx.auditLog.create({
    data: {
      userId: params.userId ?? null,
      siteId: params.siteId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      details: params.details as Prisma.InputJsonValue,
    },
  });
}

export async function generateNextNumber(
  prefix: string,
  countFn: () => Promise<number>,
  pad: number = 4
): Promise<string> {
  const existing = await countFn();
  const next = existing + 1;
  return `${prefix}-${String(next).padStart(pad, "0")}`;
}
