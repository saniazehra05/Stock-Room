import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { ExpiringClient } from "@/components/control/ExpiringClient";

export default async function ExpiringPage() {
  const { forbidden } = await requirePageUser("expiring:view");
  if (forbidden) {
    return <NotAllowedView title="Expiring soon" />;
  }
  return <ExpiringClient />;
}
