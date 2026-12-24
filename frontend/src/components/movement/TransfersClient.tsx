"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Button,
  FieldLabel,
  Input,
  PageHeader,
  SkeletonRows,
  StatusBadge,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatDateDayMonth } from "@/lib/format";
import { useToast } from "@/components/ui/ToastProvider";

interface TransferRecord {
  id: string;
  transferNumber: string;
  sentAt: string;
  status: string;
  shortfallTotal: number;
  toSite: { name: string };
}

function renderStatus(status: string): {
  label: string;
  tone: "success" | "warning" | "muted";
} {
  switch (status) {
    case "ON_THE_VAN":
    case "DISPATCHED":
      return { label: "On the van", tone: "muted" };
    case "SHORT_OPEN":
      return { label: "Short, open", tone: "warning" };
    case "RECEIVED":
    case "CLOSED":
      return {
        label: status === "CLOSED" ? "Closed" : "Received",
        tone: "success",
      };
    default:
      return { label: status, tone: "muted" };
  }
}

export function TransfersClient() {
  const { showToast } = useToast();
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ transfers: TransferRecord[] }>(
        "/api/movement/transfers"
      );
      setTransfers(res.transfers);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCloseShortfall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingId) return;
    try {
      await apiFetch("/api/movement/transfers", {
        method: "PATCH",
        body: JSON.stringify({ transferId: closingId, resolutionNote }),
      });
      showToast("Shortfall closed.");
      setClosingId(null);
      setResolutionNote("");
      await load();
    } catch (err) {
      showToast(
        err instanceof ClientApiError ? err.message : "Could not close shortfall.",
        "error"
      );
    }
  };

  const firstPrintable = transfers[0];

  return (
    <div>
      <PageHeader
        title="Transfers"
        subtitle="Shortfalls stay here until closed"
        actions={
          <>
            {firstPrintable && (
              <Link href={`/movement/transfers/${firstPrintable.id}/note`}>
                <Button variant="outline">Print note</Button>
              </Link>
            )}
            <Link href="/movement/dispatch">
              <Button>New dispatch</Button>
            </Link>
          </>
        }
      />

      {closingId && (
        <form
          onSubmit={handleCloseShortfall}
          className="mb-5 rounded-[8px] border border-[#D8DEDF] bg-[#F5F7F7] p-4"
        >
          <FieldLabel htmlFor="close-note">
            Shortfall resolution note
          </FieldLabel>
          <div className="flex flex-wrap gap-2">
            <Input
              id="close-note"
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="e.g. Verified transit damage, adjusted warehouse claim"
              className="max-w-md"
              required
            />
            <Button type="submit">Close shortfall</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setClosingId(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <TableCard>
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                <th className="px-4 py-3">Number</th>
                <th className="px-4 py-3">To</th>
                <th className="px-4 py-3">Sent on</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Shortfall</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAEB]">
              {transfers.map((tr) => {
                const st = renderStatus(tr.status);
                return (
                  <tr key={tr.id} className="hover:bg-[#FAFBFB]">
                    <td className="px-4 py-3 font-medium text-[#20272B]">
                      {tr.transferNumber}
                    </td>
                    <td className="px-4 py-3">{tr.toSite.name}</td>
                    <td className="px-4 py-3">{formatDateDayMonth(tr.sentAt)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {tr.shortfallTotal > 0 ? `${tr.shortfallTotal} units` : "—"}
                    </td>
                    <td className="px-4 py-3 text-right space-x-3">
                      <Link
                        href={`/movement/transfers/${tr.id}/note`}
                        className="text-xs font-medium text-[#0D5045] hover:underline"
                      >
                        Transfer note
                      </Link>
                      {tr.status === "SHORT_OPEN" && (
                        <button
                          type="button"
                          onClick={() => setClosingId(tr.id)}
                          className="text-xs font-medium text-[#A66B12] hover:underline"
                        >
                          Resolve
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      )}
    </div>
  );
}
