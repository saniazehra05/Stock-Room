"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AdjustmentReason } from "@prisma/client";
import {
  Banner,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  SkeletonRows,
  StateCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { requiresAdminForAdjustment } from "@/lib/business-rules";

interface BalanceItem {
  batchId: string;
  batchNumber: string;
  medicineId: string;
  medicineName: string;
  quantity: number;
}

const REASON_OPTIONS: { value: AdjustmentReason; label: string }[] = [
  { value: "DAMAGED", label: "Damaged" },
  { value: "EXPIRED", label: "Expired" },
  { value: "MISCOUNT", label: "Miscount" },
  { value: "FOUND", label: "Found" },
  { value: "SAMPLE", label: "Sample" },
  { value: "OTHER", label: "Other" },
];

export function AdjustStockClient({ siteId }: { siteId: string }) {
  const [balances, setBalances] = useState<BalanceItem[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [quantityChange, setQuantityChange] = useState(-60);
  const [reason, setReason] = useState<AdjustmentReason>("DAMAGED");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [view, setView] = useState<"FORM" | "SENT">("FORM");
  const [sentRequiresAdmin, setSentRequiresAdmin] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ balances: BalanceItem[] }>(
        `/api/control/adjust?siteId=${siteId}`
      );
      setBalances(res.balances);
      const para =
        res.balances.find(
          (b) =>
            b.medicineName.includes("Paracetamol") && b.batchNumber === "P2403"
        ) || res.balances[0];
      if (para && !selectedBatchId) {
        setSelectedBatchId(para.batchId);
      }
    } finally {
      setLoading(false);
    }
  }, [siteId, selectedBatchId]);

  useEffect(() => {
    load();
  }, [load]);

  const currentBal = balances.find((b) => b.batchId === selectedBatchId);
  const needsAdmin = requiresAdminForAdjustment(quantityChange);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!currentBal) return;

    if (reason === "OTHER" && !note.trim()) {
      setErrorMsg("A note is required when reason is Other.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/api/control/adjust", {
        method: "POST",
        body: JSON.stringify({
          siteId,
          medicineId: currentBal.medicineId,
          batchId: currentBal.batchId,
          quantityChange,
          reason,
          note: note.trim() || undefined,
        }),
      });
      setSentRequiresAdmin(needsAdmin);
      setView("SENT");
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not submit adjustment."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "SENT") {
    return (
      <div>
        <PageHeader title="Adjust stock" />
        <StateCard
          variant="success"
          title={sentRequiresAdmin ? "Sent to administrator" : "Sent for approval"}
          description="Stock does not change until it is approved."
          actions={
            <Button
              onClick={() => {
                setNote("");
                setView("FORM");
              }}
            >
              Done
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Adjust stock"
        subtitle="A reason is required"
        actions={
          <Button type="submit" form="adjust-form" disabled={submitting}>
            {submitting ? "Sending..." : "Send for approval"}
          </Button>
        }
      />

      {loading ? (
        <SkeletonRows count={3} />
      ) : (
        <form id="adjust-form" onSubmit={handleSubmit} className="space-y-5 max-w-4xl">
          {errorMsg && <Banner tone="danger">{errorMsg}</Banner>}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <FieldLabel htmlFor="adj-med">Medicine</FieldLabel>
              <Select
                id="adj-med"
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
              >
                {balances.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.medicineName} ({b.batchNumber} · {b.quantity} on hand)
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="adj-batch">Batch</FieldLabel>
              <Input
                id="adj-batch"
                value={currentBal?.batchNumber || ""}
                disabled
              />
            </div>
            <div>
              <FieldLabel htmlFor="adj-change">Change (units)</FieldLabel>
              <Input
                id="adj-change"
                type="number"
                value={quantityChange}
                onChange={(e) => setQuantityChange(Number(e.target.value) || 0)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <FieldLabel htmlFor="adj-reason">
                Reason: damaged, expired, miscount, found, sample, other
              </FieldLabel>
              <Select
                id="adj-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value as AdjustmentReason)}
              >
                {REASON_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="adj-note">Note (required for other)</FieldLabel>
              <Input
                id="adj-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                required={reason === "OTHER"}
              />
            </div>
          </div>

          {needsAdmin && (
            <Banner tone="accent-warning">
              More than 50 units. An administrator must approve this.
            </Banner>
          )}
        </form>
      )}
    </div>
  );
}
