import React from "react";
import { redirect } from "next/navigation";
import { SiteType } from "@prisma/client";
import { getSessionUser } from "@/lib/auth";
import { getDefaultHomePath } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { SignupClient } from "@/components/auth/SignupClient";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const user = await getSessionUser();
  if (user) {
    redirect(user.mustChangePassword ? "/set-password" : getDefaultHomePath(user.role));
  }

  const stores = await prisma.site.findMany({
    where: { active: true, type: SiteType.STORE },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  return <SignupClient stores={stores} />;
}
