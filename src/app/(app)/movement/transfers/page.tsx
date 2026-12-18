import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { TransfersClient } from "@/components/movement/TransfersClient";

export default async function TransfersPage() {
  const { forbidden } = await requirePageUser("transfers:view");
  if (forbidden) {
    return <NotAllowedView title="Transfers" />;
  }
  return <TransfersClient />;
}
