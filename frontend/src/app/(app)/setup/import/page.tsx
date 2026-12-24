import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { ImportClient } from "@/components/setup/ImportClient";

export default async function ImportPage() {
  const { forbidden } = await requirePageUser("import:manage");
  if (forbidden) {
    return <NotAllowedView title="Import item list" />;
  }
  return <ImportClient />;
}
