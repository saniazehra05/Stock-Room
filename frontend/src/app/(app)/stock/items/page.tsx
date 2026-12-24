import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { ItemsClient } from "@/components/stock/ItemsClient";

export default async function ItemsPage() {
  const { forbidden } = await requirePageUser("items:view");
  if (forbidden) {
    return <NotAllowedView title="Items" />;
  }
  return <ItemsClient />;
}
