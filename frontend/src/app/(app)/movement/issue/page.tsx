import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { IssueMedicineClient } from "@/components/movement/IssueMedicineClient";

export default async function IssueMedicinePage() {
  const { user, forbidden } = await requirePageUser("issue:standard");
  if (forbidden) {
    return <NotAllowedView title="Issue medicine" />;
  }
  return (
    <IssueMedicineClient
      userRole={user.role}
      siteId={user.activeSiteId || user.assignedSites[0]?.id || ""}
    />
  );
}
