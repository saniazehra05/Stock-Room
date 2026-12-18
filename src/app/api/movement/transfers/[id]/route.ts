import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireApiUser({ permission: "transfers:view" });
    const { id } = await context.params;

    const [transfer, organization] = await Promise.all([
      prisma.transfer.findFirst({
        where: {
          OR: [{ id }, { transferNumber: id }],
        },
        include: {
          fromSite: true,
          toSite: true,
          dispatchedBy: { select: { fullName: true } },
          receivedBy: { select: { fullName: true } },
          items: {
            include: {
              medicine: {
                include: { packSizes: true },
              },
              batch: true,
            },
          },
        },
      }),
      prisma.organization.findFirst(),
    ]);

    if (!transfer) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "We could not find that record." } },
        { status: 404 }
      );
    }

    return NextResponse.json({ transfer, organization });
  } catch (err) {
    return handleApiError(err);
  }
}
