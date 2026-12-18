import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { RoleCode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  checkLoginRateLimit,
  createSession,
  getClientIp,
  recordLoginAttempt,
  verifyPassword,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { getDefaultHomePath } from "@/lib/rbac";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required."),
  password: z.string().min(1, "Password is required."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { username, password } = loginSchema.parse(body);
    const ipAddress = await getClientIp();

    const allowed = await checkLoginRateLimit(username, ipAddress);
    if (!allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Too many failed sign-in attempts. Please wait 15 minutes and try again.",
          },
        },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      include: {
        role: true,
        siteAssignments: {
          include: { site: true },
        },
      },
    });

    if (!user || !user.active) {
      await recordLoginAttempt(username, ipAddress, false);
      return NextResponse.json(
        {
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Wrong username or password.",
          },
        },
        { status: 401 }
      );
    }

    const passwordMatch = await verifyPassword(password, user.passwordHash);
    if (!passwordMatch) {
      await recordLoginAttempt(username, ipAddress, false);
      return NextResponse.json(
        {
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Wrong username or password.",
          },
        },
        { status: 401 }
      );
    }

    await recordLoginAttempt(username, ipAddress, true);

    const activeSites = user.siteAssignments
      .map((a) => a.site)
      .filter((s) => s.active);

    const defaultSiteId =
      user.role.code === RoleCode.ADMINISTRATOR ? null : activeSites[0]?.id ?? null;

    await createSession(user.id, defaultSiteId);

    await writeAuditLog(prisma, {
      userId: user.id,
      siteId: defaultSiteId,
      action: "USER_SIGN_IN",
      entityType: "User",
      entityId: user.id,
      details: { username: user.username, role: user.role.code },
    });

    return NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role.code,
        mustChangePassword: user.mustChangePassword,
      },
      redirectTo: user.mustChangePassword
        ? "/set-password"
        : getDefaultHomePath(user.role.code),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
