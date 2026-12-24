import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { VanArrivalsClient } from "@/components/movement/VanArrivalsClient";

export default async function VanArrivalsPage() {
  const { user, forbidden } = await requirePageUser("van:receive");
  if (forbidden) {
    return <NotAllowedView title="Van arrivals" />;
  }
  return (
    <VanArrivalsClient
      siteId={user.activeSiteId || user.assignedSites[0]?.id || ""}
    />
  );
}
