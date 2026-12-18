import { NextRequest, NextResponse } from "next/server";
import { RoleCode } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";

export async function GET(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "schedule_h:view" });
    const fromParam = req.nextUrl.searchParams.get("from");
    const toParam = req.nextUrl.searchParams.get("to");

    const whereDate: { gte?: Date; lte?: Date } = {};
    if (fromParam) {
      whereDate.gte = new Date(`${fromParam}T00:00:00Z`);
    }
    if (toParam) {
      whereDate.lte = new Date(`${toParam}T23:59:59Z`);
    }

    const [entries, organization] = await Promise.all([
      prisma.scheduleHIssue.findMany({
        where: {
          ...(user.role !== RoleCode.ADMINISTRATOR && user.activeSiteId
            ? { siteId: user.activeSiteId }
            : {}),
          ...(fromParam || toParam ? { issuedAt: whereDate } : {}),
        },
        include: {
          site: true,
          medicine: true,
          batch: true,
          prescription: true,
          issuedBy: { select: { fullName: true } },
        },
        orderBy: { issuedAt: "asc" },
      }),
      prisma.organization.findFirst(),
    ]);

    return NextResponse.json({
      entries: entries.map((e) => ({
        id: e.id,
        issuedAt: e.issuedAt,
        siteName: e.site.name,
        medicineName: e.medicine.name,
        batchNumber: e.batch.batchNumber,
        quantity: e.quantity,
        doctorName: e.prescription.doctorName,
        registrationNumber: e.prescription.registrationNumber,
        prescriptionDate: e.prescription.prescriptionDate,
        pharmacistName: e.issuedBy.fullName,
      })),
      organization,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
