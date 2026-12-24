import React from "react";
import { requirePageUser } from "@/lib/page-guard";
import { NotAllowedView } from "@/components/ui/StateViews";
import { ScheduleHClient } from "@/components/control/ScheduleHClient";

export default async function ScheduleHPage() {
  const { forbidden } = await requirePageUser("schedule_h:view");
  if (forbidden) {
    return <NotAllowedView title="Schedule H register" />;
  }
  return <ScheduleHClient />;
}
