import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { hasPermission } from "@/lib/rbac";
import { NotAllowedView } from "@/components/ui/StateViews";
import { FindStockClient } from "@/components/stock/FindStockClient";

export default async function FindStockPage() {
  const { user, forbidden } = await requirePageUser("stock:find");
  if (forbidden) {
    return <NotAllowedView title="Find stock" />;
  }
  return (
    <FindStockClient canViewStockCard={hasPermission(user.role, "stock:card:view")} />
  );
}
