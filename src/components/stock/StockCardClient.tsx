"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Banner,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  SkeletonRows,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatDateTimeCompact } from "@/lib/format";
import { useToast } from "@/components/ui/ToastProvider";
import { NotFoundView } from "@/components/ui/StateViews";

interface MovementRow {
  id: string;
  createdAt: string;
  movementType: string;
  batchNumber: string;
  quantityChange: number;
  balanceAfter: number;
  referenceNumber: string | null;
  reason: string | null;
  byUser: string;
  byRole: string;
  isReversed: boolean;
}

interface StockCardResponse {
  medicine: { id: string; name: string; unitLabel: string };
  site: { id: string; name: string };
  movements: MovementRow[];
}

function formatMovementType(type: string) {
  switch (type) {
    case "TRANSFER_IN":
      return "Transfer in";
    case "TRANSFER_OUT":
      return "Transfer out";
    case "ISSUE":
      return "Issue";
    case "RECEIPT":
      return "Receipt";
    case "COUNT_ADJUSTMENT":
      return "Count adjustment";
    case "ADJUSTMENT":
      return "Adjustment";
    case "RETURN_OUT":
      return "Return out";
    case "REVERSAL":
      return "Reversal";
    default:
      return type;
  }
}

export function StockCardClient({
  canReverse,
  defaultSiteId,
}: {
  canReverse: boolean;
  defaultSiteId: string;
}) {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const medicineId = searchParams.get("medicineId") || "";
  const siteId = searchParams.get("siteId") || defaultSiteId;

  const [data, setData] = useState<StockCardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!medicineId) {
      // Fall back to Paracetamol by querying find API
      try {
        const found = await apiFetch<{ medicine: { id: string } | null }>(
          "/api/stock/find?q=Paracetamol"
        );
        if (!found.medicine) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const card = await apiFetch<StockCardResponse>(
          `/api/stock/card?medicineId=${found.medicine.id}&siteId=${siteId}`
        );
        setData(card);
      } catch {
        setNotFound(true);
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const card = await apiFetch<StockCardResponse>(
        `/api/stock/card?medicineId=${medicineId}&siteId=${siteId}`
      );
      setData(card);
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 404) {
        setNotFound(true);
      }
    } finally {
      setLoading(false);
    }
  }, [medicineId, siteId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExportCsv = () => {
    if (!data) return;
    const header = ["Date and time", "Type", "Batch", "Change", "Balance", "By", "Reason"];
    const lines = data.movements.map((m) => [
      formatDateTimeCompact(m.createdAt),
      formatMovementType(m.movementType),
      m.batchNumber,
      String(m.quantityChange),
      String(m.balanceAfter),
      m.byUser,
      m.reason || "",
    ]);
    const csv = [header, ...lines]
      .map((row) => row.map((c) => `"${c.replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stock-card-${data.medicine.name.replace(/\s+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingId) return;
    setSubmitting(true);
    try {
      await apiFetch("/api/stock/card", {
        method: "POST",
        body: JSON.stringify({ movementId: reversingId, reason: reverseReason }),
      });
      showToast("Reversing entry recorded.");
      setReversingId(null);
      setReverseReason("");
      await load();
    } catch (err) {
      showToast(
        err instanceof ClientApiError ? err.message : "Could not reverse entry.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (notFound) {
    return <NotFoundView />;
  }

  return (
    <div>
      <PageHeader
        title={data ? `Stock card: ${data.medicine.name}` : "Stock card"}
        subtitle={
          data ? `${data.site.name} · entries cannot be edited` : "Loading history..."
        }
        actions={
          <>
            <Button variant="outline" onClick={handleExportCsv} disabled={!data}>
              Export
            </Button>
            <Button variant="outline" onClick={() => window.print()} disabled={!data}>
              Print
            </Button>
            {canReverse && data && data.movements.some((m) => !m.isReversed && m.movementType !== "REVERSAL") && (
              <Button
                variant="outline"
                onClick={() => {
                  const latest = [...data.movements]
                    .reverse()
                    .find((m) => !m.isReversed && m.movementType !== "REVERSAL");
                  if (latest) setReversingId(latest.id);
                }}
              >
                Reverse an entry
              </Button>
            )}
          </>
        }
      />

      {reversingId && (
        <form
          onSubmit={handleReverseSubmit}
          className="no-print mb-5 rounded-[8px] border border-[#D8DEDF] bg-[#F5F7F7] p-4"
        >
          <div className="mb-3 text-sm font-semibold text-[#20272B]">
            Create reversing entry (original record stays intact)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="reverse-select">Entry to reverse</FieldLabel>
              <select
                id="reverse-select"
                value={reversingId}
                onChange={(e) => setReversingId(e.target.value)}
                className="h-10 w-full rounded-[6px] border border-[#B8C2C5] bg-white px-3 text-sm"
              >
                {data?.movements
                  .filter((m) => !m.isReversed && m.movementType !== "REVERSAL")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {formatDateTimeCompact(m.createdAt)} · {formatMovementType(m.movementType)} ·{" "}
                      {m.batchNumber} ({m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="reverse-reason">Reason (required)</FieldLabel>
              <Input
                id="reverse-reason"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="e.g. Wrong quantity entered at counter"
                required
              />
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Button type="submit" disabled={submitting}>
              {submitting ? "Posting reversal..." : "Post reversing entry"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReversingId(null);
                setReverseReason("");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <SkeletonRows count={5} />
      ) : data && data.movements.length === 0 ? (
        <Banner tone="warning">
          No stock movements recorded yet for {data.medicine.name} at {data.site.name}.
        </Banner>
      ) : data ? (
        <TableCard className="print-sheet">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                <th className="px-4 py-3">Date and time</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">Change</th>
                <th className="px-4 py-3">Balance</th>
                <th className="px-4 py-3">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAEB]">
              {data.movements.map((m) => (
                <tr key={m.id} className="hover:bg-[#FAFBFB]">
                  <td className="px-4 py-3 text-[#20272B]">
                    {formatDateTimeCompact(m.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-[#20272B]">
                    {formatMovementType(m.movementType)}
                    {m.isReversed && (
                      <span className="ml-2 text-xs text-[#68747A]">(Reversed)</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#20272B]">{m.batchNumber}</td>
                  <td className="px-4 py-3 tabular-nums font-medium">
                    {m.quantityChange > 0
                      ? `+${m.quantityChange}`
                      : `−${Math.abs(m.quantityChange)}`}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-[#20272B]">
                    {m.balanceAfter}
                  </td>
                  <td className="px-4 py-3 text-[#20272B]">{m.byUser}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      ) : null}
    </div>
  );
}
