import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { TransferStatus } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";
import { receiveTransferTransaction } from "@/services/stock-service";

export async function GET(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "van:receive" });
    const siteId =
      req.nextUrl.searchParams.get("siteId") ||
      user.activeSiteId ||
      user.assignedSites[0]?.id;
    const transferNumber = req.nextUrl.searchParams.get("number")?.trim();

    const pendingTransfers = await prisma.transfer.findMany({
      where: {
        ...(siteId ? { toSiteId: siteId } : {}),
        status: { in: [TransferStatus.ON_THE_VAN, TransferStatus.DISPATCHED] },
      },
      include: {
        fromSite: true,
        toSite: true,
        items: { include: { medicine: true, batch: true } },
      },
      orderBy: { sentAt: "desc" },
    });

    if (transferNumber) {
      const found = await prisma.transfer.findFirst({
        where: {
          transferNumber: { equals: transferNumber, mode: "insensitive" },
          ...(siteId ? { toSiteId: siteId } : {}),
        },
        include: {
          fromSite: true,
          toSite: true,
          items: { include: { medicine: true, batch: true } },
        },
      });
      return NextResponse.json({ transfer: found, pendingTransfers });
    }

    return NextResponse.json({
      transfer: pendingTransfers[0] ?? null,
      pendingTransfers,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const receiveSchema = z.object({
  siteId: z.string().optional(),
  transferId: z.string().min(1),
  managerNote: z.string().optional(),
  items: z.array(
    z.object({
      transferItemId: z.string().min(1),
      arrivedQty: z.number().int().nonnegative(),
    })
  ),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ permission: "van:receive" });
    const body = receiveSchema.parse(await req.json());
    const siteId = body.siteId || user.activeSiteId || user.assignedSites[0]?.id;

    if (!siteId) {
      return NextResponse.json(
        { error: { code: "SITE_REQUIRED", message: "Store site is required." } },
        { status: 400 }
      );
    }

    const result = await receiveTransferTransaction({
      userId: user.userId,
      siteId,
      transferId: body.transferId,
      managerNote: body.managerNote,
      items: body.items,
    });

    return NextResponse.json({ result });
  } catch (err) {
    return handleApiError(err);
  }
}
