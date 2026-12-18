import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { RequestsClient } from "@/components/movement/RequestsClient";

export default async function RequestsPage() {
  const { user, forbidden } = await requirePageUser("requests:view");
  if (forbidden) {
    return <NotAllowedView title="Request stock" />;
  }
  return (
    <RequestsClient
      userRole={user.role}
      siteId={user.activeSiteId || user.assignedSites[0]?.id || ""}
    />
  );
}
