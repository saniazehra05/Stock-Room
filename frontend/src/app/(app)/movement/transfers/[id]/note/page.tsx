import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { TransferNoteClient } from "@/components/movement/TransferNoteClient";

export default async function TransferNotePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { forbidden } = await requirePageUser("transfers:view");
  if (forbidden) {
    return <NotAllowedView title="Stock transfer note" />;
  }
  const { id } = await params;
  return <TransferNoteClient transferId={id} />;
}
