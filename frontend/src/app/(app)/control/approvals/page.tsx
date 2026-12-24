import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { ApprovalsClient } from "@/components/control/ApprovalsClient";

export default async function ApprovalsPage() {
  const { forbidden } = await requirePageUser("count:approve");
  if (forbidden) {
    return <NotAllowedView title="Count approvals" />;
  }
  return <ApprovalsClient />;
}
