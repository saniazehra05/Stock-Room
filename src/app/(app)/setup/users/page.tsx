import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { UsersClient } from "@/components/setup/UsersClient";

export default async function UsersPage() {
  const { forbidden } = await requirePageUser("users:manage");
  if (forbidden) {
    return <NotAllowedView title="Users" />;
  }
  return <UsersClient />;
}
