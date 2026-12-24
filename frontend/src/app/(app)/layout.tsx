import React from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?reason=signed_out");
  }
  if (user.mustChangePassword) {
    redirect("/set-password");
  }

  return <AppShell user={user}>{children}</AppShell>;
}
