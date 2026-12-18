import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { TransferStatus } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    await requireApiUser({ permission: "transfers:view" });

    const transfers = await prisma.transfer.findMany({
      include: {
        fromSite: true,
        toSite: true,
        items: { include: { medicine: true, batch: true } },
      },
      orderBy: { sentAt: "desc" },
    });

    return NextResponse.json({ transfers });
  } catch (err) {
    return handleApiError(err);
  }
}

const closeSchema = z.object({
  transferId: z.string().min(1),
  resolutionNote: z.string().trim().min(2, "Resolution note is required."),
});

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "dispatch:create" });
    const { transferId, resolutionNote } = closeSchema.parse(await req.json());

    const transfer = await prisma.transfer.findUnique({ where: { id: transferId } });
    if (!transfer) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Transfer not found." } },
        { status: 404 }
      );
    }

    const updated = await prisma.transfer.update({
      where: { id: transferId },
      data: {
        status: TransferStatus.CLOSED,
        managerNote: transfer.managerNote
          ? `${transfer.managerNote} | Closed: ${resolutionNote}`
          : `Closed: ${resolutionNote}`,
      },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "CLOSE_TRANSFER_SHORTFALL",
      entityType: "Transfer",
      entityId: transfer.id,
      details: { transferNumber: transfer.transferNumber, resolutionNote },
    });

    return NextResponse.json({ transfer: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
