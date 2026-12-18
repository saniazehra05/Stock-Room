import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { SuppliersClient } from "@/components/setup/SuppliersClient";

export default async function SuppliersPage() {
  const { forbidden } = await requirePageUser("suppliers:manage");
  if (forbidden) {
    return <NotAllowedView title="Suppliers" />;
  }
  return <SuppliersClient />;
}
