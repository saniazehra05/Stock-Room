import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { RoleCode } from "@prisma/client";
import { canUserAccessSite, getSessionUser, requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-response";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "You were signed out. Please sign in again." } },
      { status: 401 }
    );
  }
  return NextResponse.json({ user });
}

const switchSiteSchema = z.object({
  siteId: z.string().nullable(),
});

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireApiUser();
    const { siteId } = switchSiteSchema.parse(await req.json());

    if (siteId === null) {
      if (user.role !== RoleCode.ADMINISTRATOR) {
        return NextResponse.json(
          { error: { code: "FORBIDDEN", message: "Only administrators can view all sites." } },
          { status: 403 }
        );
      }
      await prisma.session.update({
        where: { id: user.sessionId },
        data: { activeSiteId: null },
      });
      return NextResponse.json({ ok: true, activeSiteId: null });
    }

    if (!canUserAccessSite(user, siteId)) {
      return NextResponse.json(
        { error: { code: "FORBIDDEN", message: "You do not have access to this site." } },
        { status: 403 }
      );
    }

    await prisma.session.update({
      where: { id: user.sessionId },
      data: { activeSiteId: siteId },
    });

    return NextResponse.json({ ok: true, activeSiteId: siteId });
  } catch (err) {
    return handleApiError(err);
  }
}
