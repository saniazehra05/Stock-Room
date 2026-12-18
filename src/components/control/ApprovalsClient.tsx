"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Banner,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  SkeletonRows,
  StateCard,
  StatusBadge,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { useToast } from "@/components/ui/ToastProvider";

interface CountApprovalRow {
  id: string;
  countNumber: string;
  siteName: string;
  medicineName: string;
  batchNumber: string;
  expectedQty: number;
  countedQty: number;
  difference: number;
  canYouApprove: boolean;
  whoCanApprove: string;
}

interface AdjustmentApprovalRow {
  id: string;
  adjustmentNumber: string;
  siteName: string;
  medicineName: string;
  batchNumber: string;
  quantityChange: number;
  reason: string;
  note: string | null;
  requiresAdmin: boolean;
  requestedBy: string;
  canYouApprove: boolean;
}

export function ApprovalsClient() {
  const { showToast } = useToast();
  const [countItems, setCountItems] = useState<CountApprovalRow[]>([]);
  const [adjustments, setAdjustments] = useState<AdjustmentApprovalRow[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [reason, setReason] = useState("Miscount");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [approvedInfo, setApprovedInfo] = useState<{
    medicineName: string;
    batchNumber: string;
    expectedQty: number;
    countedQty: number;
    reason: string;
    action: "APPROVE" | "RECOUNT";
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        countItems: CountApprovalRow[];
        adjustments: AdjustmentApprovalRow[];
      }>("/api/control/approvals");
      setCountItems(res.countItems);
      setAdjustments(res.adjustments);
      if (res.countItems.length > 0) {
        setSelectedId((prev) =>
          res.countItems.some((c) => c.id === prev) ? prev : res.countItems[0].id
        );
      } else {
        setSelectedId("");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedItem = countItems.find((c) => c.id === selectedId);

  const handleCountDecision = async (action: "APPROVE" | "RECOUNT") => {
    if (!selectedItem) return;
    setErrorMsg(null);
    if (!reason.trim()) {
      setErrorMsg("A reason is required.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch("/api/control/approvals", {
        method: "POST",
        body: JSON.stringify({
          kind: "COUNT",
          itemId: selectedItem.id,
          action,
          reason,
        }),
      });
      setApprovedInfo({
        medicineName: selectedItem.medicineName.split(" ")[0],
        batchNumber: selectedItem.batchNumber,
        expectedQty: selectedItem.expectedQty,
        countedQty: selectedItem.countedQty,
        reason: reason.trim().toLowerCase(),
        action,
      });
      await load();
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not process decision."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustmentDecision = async (
    adjustmentId: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/control/approvals", {
        method: "POST",
        body: JSON.stringify({
          kind: "ADJUSTMENT",
          adjustmentId,
          decision,
        }),
      });
      showToast(
        decision === "APPROVED"
          ? "Stock adjustment approved and applied."
          : "Stock adjustment rejected."
      );
      await load();
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not decide adjustment."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (approvedInfo) {
    return (
      <div>
        <PageHeader title="Count approvals" />
        <StateCard
          variant="success"
          title={
            approvedInfo.action === "APPROVE"
              ? "Difference approved"
              : "Recount requested"
          }
          description={
            approvedInfo.action === "APPROVE"
              ? `${approvedInfo.medicineName} ${approvedInfo.batchNumber} changed from ${approvedInfo.expectedQty} to ${approvedInfo.countedQty}. Reason: ${approvedInfo.reason}.`
              : `Recount requested for ${approvedInfo.medicineName} ${approvedInfo.batchNumber}. Reason: ${approvedInfo.reason}.`
          }
          actions={
            <Button onClick={() => setApprovedInfo(null)}>Back to approvals</Button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Count approvals"
        subtitle="Stock changes only after approval"
      />

      {errorMsg && (
        <Banner tone="danger" className="mb-4">
          {errorMsg}
        </Banner>
      )}

      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <div className="space-y-8">
          {countItems.length === 0 ? (
            <Banner tone="success">No pending stock count differences.</Banner>
          ) : (
            <div className="space-y-5">
              <TableCard>
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                      <th className="px-4 py-3">Medicine</th>
                      <th className="px-4 py-3">Expected</th>
                      <th className="px-4 py-3">Counted</th>
                      <th className="px-4 py-3">Difference</th>
                      <th className="px-4 py-3">Who can approve</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EAEB]">
                    {countItems.map((item) => {
                      const diffAbs = Math.abs(item.difference);
                      const diffLabel =
                        item.difference === 0
                          ? "Match"
                          : `${diffAbs} ${item.difference < 0 ? "short" : "over"}`;
                      const isSelected = item.id === selectedId;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setSelectedId(item.id)}
                          className={`cursor-pointer ${
                            isSelected ? "bg-[#F4F9F7]" : "hover:bg-[#FAFBFB]"
                          }`}
                        >
                          <td className="px-4 py-3 font-medium text-[#20272B]">
                            {item.medicineName.replace(" tablet", "").replace(" capsule", "")},{" "}
                            {item.batchNumber}
                          </td>
                          <td className="px-4 py-3 tabular-nums">{item.expectedQty}</td>
                          <td className="px-4 py-3 tabular-nums">{item.countedQty}</td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              tone={item.canYouApprove ? "muted" : "warning"}
                            >
                              {diffLabel}
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              tone={item.canYouApprove ? "success" : "warning"}
                            >
                              {item.whoCanApprove}
                            </StatusBadge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableCard>

              {selectedItem && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="w-full max-w-sm">
                      <FieldLabel htmlFor="count-reason">
                        Reason for {selectedItem.medicineName.split(" ")[0]}
                      </FieldLabel>
                      <Input
                        id="count-reason"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        required
                      />
                    </div>
                    <Button
                      type="button"
                      disabled={submitting || !selectedItem.canYouApprove}
                      onClick={() => handleCountDecision("APPROVE")}
                    >
                      Approve
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => handleCountDecision("RECOUNT")}
                    >
                      Ask to recount
                    </Button>
                  </div>
                  <p className="text-[12.5px] text-[#68747A]">
                    You can approve up to 1 unit or 0.5% of expected, whichever is more.
                  </p>
                </div>
              )}
            </div>
          )}

          {adjustments.length > 0 && (
            <div>
              <h2 className="mb-3 font-heading text-base font-bold text-[#20272B]">
                Pending stock adjustments
              </h2>
              <TableCard>
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                      <th className="px-4 py-3">Number</th>
                      <th className="px-4 py-3">Site</th>
                      <th className="px-4 py-3">Medicine</th>
                      <th className="px-4 py-3">Batch</th>
                      <th className="px-4 py-3">Change</th>
                      <th className="px-4 py-3">Reason</th>
                      <th className="px-4 py-3">Authority</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EAEB]">
                    {adjustments.map((adj) => (
                      <tr key={adj.id}>
                        <td className="px-4 py-3 font-medium">
                          {adj.adjustmentNumber}
                        </td>
                        <td className="px-4 py-3">{adj.siteName}</td>
                        <td className="px-4 py-3">{adj.medicineName}</td>
                        <td className="px-4 py-3">{adj.batchNumber}</td>
                        <td className="px-4 py-3 tabular-nums font-medium">
                          {adj.quantityChange > 0
                            ? `+${adj.quantityChange}`
                            : adj.quantityChange}
                        </td>
                        <td className="px-4 py-3">
                          {adj.reason}
                          {adj.note ? ` (${adj.note})` : ""}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            tone={adj.requiresAdmin ? "warning" : "success"}
                          >
                            {adj.requiresAdmin ? "Administrator" : "Manager"}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-right space-x-2">
                          <Button
                            size="sm"
                            disabled={!adj.canYouApprove || submitting}
                            onClick={() =>
                              handleAdjustmentDecision(adj.id, "APPROVED")
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={submitting}
                            onClick={() =>
                              handleAdjustmentDecision(adj.id, "REJECTED")
                            }
                          >
                            Reject
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableCard>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
