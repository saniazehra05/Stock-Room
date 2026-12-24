import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { OrdersClient } from "@/components/movement/OrdersClient";

export default async function OrdersPage() {
  const { forbidden } = await requirePageUser("po:view");
  if (forbidden) {
    return <NotAllowedView title="Purchase orders" />;
  }
  return <OrdersClient />;
}
