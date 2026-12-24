import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { DashboardClient } from "@/components/stock/DashboardClient";

export default async function DashboardPage() {
  const { user, forbidden } = await requirePageUser("dashboard:view");
  if (forbidden) {
    return <NotAllowedView title="Dashboard" />;
  }
  return <DashboardClient userRole={user.role} />;
}
