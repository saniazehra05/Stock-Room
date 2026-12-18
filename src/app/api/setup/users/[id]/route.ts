import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";

const toggleSchema = z.object({
  active: z.boolean(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireApiUser({ permission: "users:manage" });
    const { id } = await context.params;
    const { active } = toggleSchema.parse(await req.json());

    if (id === admin.userId && !active) {
      return NextResponse.json(
        { error: { code: "CANNOT_DISABLE_SELF", message: "You cannot switch off your own active administrator account." } },
        { status: 400 }
      );
    }

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "User not found." } },
        { status: 404 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { active },
      });
      if (!active) {
        // Immediately sign out deactivated user while preserving all history
        await tx.session.deleteMany({ where: { userId: id } });
      }
      await writeAuditLog(tx, {
        userId: admin.userId,
        action: active ? "ACTIVATE_USER" : "DEACTIVATE_USER",
        entityType: "User",
        entityId: id,
        details: { username: target.username, active },
      });
    });

    return NextResponse.json({ ok: true, active });
  } catch (err) {
    return handleApiError(err);
  }
}
