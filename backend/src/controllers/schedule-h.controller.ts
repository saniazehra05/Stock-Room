import { RoleCode } from "@prisma/client";
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/database";
import { requireSiteAccess } from "../middleware/permission.middleware";

const dateQuerySchema = z.object({
  from: z.string().date().optional(),
  to: z.string().date().optional(),
});

export async function list(req: Request, res: Response): Promise<void> {
  const query = dateQuerySchema.parse({
    from: typeof req.query.from === "string" ? req.query.from : undefined,
    to: typeof req.query.to === "string" ? req.query.to : undefined,
  });
  const user = req.user!;
  const siteId =
    user.role === RoleCode.ADMINISTRATOR
      ? undefined
      : user.activeSiteId || user.assignedSites[0]?.id;
  if (siteId) requireSiteAccess(siteId, user);
  const from = query.from ? new Date(`${query.from}T00:00:00.000Z`) : undefined;
  const to = query.to ? new Date(`${query.to}T23:59:59.999Z`) : undefined;
  const entriesPromise =
    user.role === RoleCode.ADMINISTRATOR || siteId
      ? prisma.scheduleHIssue.findMany({
          where: {
            ...(siteId ? { siteId } : {}),
            ...(from || to ? { issuedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
          },
          include: {
            site: true,
            medicine: true,
            batch: true,
            prescription: true,
            issuedBy: { select: { fullName: true } },
          },
          orderBy: { issuedAt: "asc" },
        })
      : Promise.resolve([]);
  const [entries, organization] = await Promise.all([
    entriesPromise,
    prisma.organization.findFirst(),
  ]);
  res.json({
    entries: entries.map((entry) => ({
      id: entry.id,
      issuedAt: entry.issuedAt,
      siteName: entry.site.name,
      medicineName: entry.medicine.name,
      batchNumber: entry.batch.batchNumber,
      quantity: entry.quantity,
      doctorName: entry.prescription.doctorName,
      registrationNumber: entry.prescription.registrationNumber,
      prescriptionDate: entry.prescription.prescriptionDate,
      pharmacistName: entry.issuedBy.fullName,
    })),
    organization,
  });
}
