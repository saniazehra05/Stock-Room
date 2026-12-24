import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getDefaultHomePath } from "@/lib/rbac";
import { SignupClient } from "@/components/auth/SignupClient";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const user = await getSessionUser();
  if (user) {
    redirect(user.mustChangePassword ? "/set-password" : getDefaultHomePath(user.role));
  }

  return <SignupClient stores={[]} />;
}
