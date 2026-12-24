import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { SitesClient } from "@/components/setup/SitesClient";

export default async function SitesPage() {
  const { forbidden } = await requirePageUser("sites:manage");
  if (forbidden) {
    return <NotAllowedView title="Sites and racks" />;
  }
  return <SitesClient />;
}
