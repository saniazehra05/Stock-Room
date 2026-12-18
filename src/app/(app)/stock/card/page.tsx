import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { hasPermission } from "@/lib/rbac";
import { NotAllowedView } from "@/components/ui/StateViews";
import { StockCardClient } from "@/components/stock/StockCardClient";

export default async function StockCardPage() {
  const { user, forbidden } = await requirePageUser("stock:card:view");
  if (forbidden) {
    return <NotAllowedView title="Stock card" />;
  }
  return (
    <StockCardClient
      canReverse={hasPermission(user.role, "stock:card:reverse")}
      defaultSiteId={user.activeSiteId || user.assignedSites[0]?.id || ""}
    />
  );
}
