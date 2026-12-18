import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, requireApiUser } from "@/lib/auth";
import { validateNewPassword } from "@/lib/business-rules";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { getDefaultHomePath } from "@/lib/rbac";

const changeSchema = z.object({
  newPassword: z.string().min(1, "New password is required."),
  confirmPassword: z.string().min(1, "Confirm password is required."),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireApiUser({ allowPendingPassword: true });
    const body = await req.json();
    const { newPassword, confirmPassword } = changeSchema.parse(body);

    const check = validateNewPassword(
      newPassword,
      confirmPassword,
      user.fullName,
      user.username
    );

    if (!check.valid) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_PASSWORD",
            message: check.error,
          },
        },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(newPassword);

    await prisma.user.update({
      where: { id: user.userId },
      data: {
        passwordHash,
        mustChangePassword: false,
      },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "PASSWORD_CHANGED",
      entityType: "User",
      entityId: user.userId,
      details: { firstTimeSetup: user.mustChangePassword },
    });

    return NextResponse.json({
      ok: true,
      redirectTo: getDefaultHomePath(user.role),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
