import { NextResponse } from "next/server";
import { clearSession, getSessionUser } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

export async function POST() {
  const user = await getSessionUser();
  if (user) {
    await writeAuditLog(prisma, {
      userId: user.userId,
      siteId: user.activeSiteId,
      action: "USER_SIGN_OUT",
      entityType: "User",
      entityId: user.userId,
      details: { username: user.username },
    }).catch(() => {});
  }
  await clearSession();
  return NextResponse.json({ ok: true });
}
