import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { RoleCode, SiteType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  checkLoginRateLimit,
  createSession,
  getClientIp,
  hashPassword,
  recordLoginAttempt,
} from "@/lib/auth";
import { validateNewPassword } from "@/lib/business-rules";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-response";
import { getDefaultHomePath } from "@/lib/rbac";

const signupSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required."),
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters.")
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "Username may contain only letters, numbers, dot, underscore, or hyphen."
    ),
  siteId: z.string().min(1, "Select your store branch."),
  password: z.string().min(1, "Password is required."),
  confirmPassword: z.string().min(1, "Confirm password is required."),
});

export async function POST(req: NextRequest) {
  try {
    const body = signupSchema.parse(await req.json());
    const ipAddress = await getClientIp();
    const normalizedUsername = body.username.toLowerCase();

    const allowed = await checkLoginRateLimit(normalizedUsername, ipAddress);
    if (!allowed) {
      return NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Too many attempts. Please wait 15 minutes and try again.",
          },
        },
        { status: 429 }
      );
    }

    const passwordCheck = validateNewPassword(
      body.password,
      body.confirmPassword,
      body.fullName,
      normalizedUsername
    );
    if (!passwordCheck.valid) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_PASSWORD",
            message: passwordCheck.error,
          },
        },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { username: normalizedUsername },
    });
    if (existing) {
      return NextResponse.json(
        {
          error: {
            code: "USERNAME_EXISTS",
            message: "That username is already taken. Choose another one.",
          },
        },
        { status: 409 }
      );
    }

    // Public sign-up is strictly limited to active Store sites and Store Staff role
    const site = await prisma.site.findFirst({
      where: {
        id: body.siteId,
        active: true,
        type: SiteType.STORE,
      },
    });
    if (!site) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_SITE",
            message: "Selected store branch is not available for sign-up.",
          },
        },
        { status: 400 }
      );
    }

    const staffRole = await prisma.role.findUniqueOrThrow({
      where: { code: RoleCode.STORE_STAFF },
    });

    const passwordHash = await hashPassword(body.password);

    const created = await prisma.user.create({
      data: {
        username: normalizedUsername,
        fullName: body.fullName,
        passwordHash,
        roleId: staffRole.id,
        active: true,
        mustChangePassword: false,
        siteAssignments: {
          create: [{ siteId: site.id }],
        },
      },
    });

    await recordLoginAttempt(normalizedUsername, ipAddress, true);
    await createSession(created.id, site.id);

    await writeAuditLog(prisma, {
      userId: created.id,
      siteId: site.id,
      action: "USER_SIGN_UP",
      entityType: "User",
      entityId: created.id,
      details: {
        username: created.username,
        fullName: created.fullName,
        assignedRole: RoleCode.STORE_STAFF,
        siteName: site.name,
      },
    });

    return NextResponse.json(
      {
        user: {
          id: created.id,
          username: created.username,
          fullName: created.fullName,
          role: RoleCode.STORE_STAFF,
        },
        redirectTo: getDefaultHomePath(RoleCode.STORE_STAFF),
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
