import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { BlindCountClient } from "@/components/control/BlindCountClient";

export default async function BlindCountPage() {
  const { user, forbidden } = await requirePageUser("count:submit");
  if (forbidden) {
    return <NotAllowedView title="Count" />;
  }
  return (
    <BlindCountClient
      siteId={user.activeSiteId || user.assignedSites[0]?.id || ""}
    />
  );
}
