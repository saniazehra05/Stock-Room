import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { ReceiveDeliveryClient } from "@/components/movement/ReceiveDeliveryClient";

export default async function ReceiveDeliveryPage() {
  const { forbidden } = await requirePageUser("delivery:receive");
  if (forbidden) {
    return <NotAllowedView title="Receive delivery" />;
  }
  return <ReceiveDeliveryClient />;
}
