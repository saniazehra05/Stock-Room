import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { AdjustStockClient } from "@/components/control/AdjustStockClient";

export default async function AdjustStockPage() {
  const { user, forbidden } = await requirePageUser("adjust:create");
  if (forbidden) {
    return <NotAllowedView title="Adjust stock" />;
  }
  return (
    <AdjustStockClient
      siteId={user.activeSiteId || user.assignedSites[0]?.id || ""}
    />
  );
}
