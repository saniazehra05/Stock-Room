import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { DispatchClient } from "@/components/movement/DispatchClient";

export default async function DispatchPage() {
  const { forbidden } = await requirePageUser("dispatch:create");
  if (forbidden) {
    return <NotAllowedView title="Dispatch" />;
  }
  return <DispatchClient />;
}
