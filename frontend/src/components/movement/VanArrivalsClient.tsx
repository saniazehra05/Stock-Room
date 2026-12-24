"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Camera } from "lucide-react";
import {
  Banner,
  BarcodeScannerModal,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  SkeletonRows,
  StateCard,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { evaluateTransferShortage } from "@/lib/business-rules";
import { formatDateShort, formatDateTimeCompact } from "@/lib/format";
import { ConnectionLostView } from "@/components/ui/StateViews";

interface TransferItemRow {
  id: string;
  sentQty: number;
  medicine: { name: string; unitLabel: string };
  batch: { batchNumber: string; expiryDate: string };
}

interface VanTransfer {
  id: string;
  transferNumber: string;
  sentAt: string;
  status: string;
  fromSite: { name: string };
  items: TransferItemRow[];
}

export function VanArrivalsClient({ siteId }: { siteId: string }) {
  const [transferNumberInput, setTransferNumberInput] = useState("");
  const [transfer, setTransfer] = useState<VanTransfer | null>(null);
  const [pendingList, setPendingList] = useState<VanTransfer[]>([]);
  const [arrivedMap, setArrivedMap] = useState<Record<string, number>>({});
  const [managerNote, setManagerNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [view, setView] = useState<"FORM" | "SUCCESS" | "CONNECTION_LOST">("FORM");
  const [receivedResult, setReceivedResult] = useState<{
    transferNumber: string;
    totalReceivedUnits: number;
    shortfallTotal: number;
    shortageSummary: string;
  } | null>(null);

  const hydrateTransfer = (tr: VanTransfer | null) => {
    setTransfer(tr);
    if (tr) {
      setTransferNumberInput(tr.transferNumber);
      const map: Record<string, number> = {};
      tr.items.forEach((it) => {
        map[it.id] = it.sentQty;
      });
      setArrivedMap(map);
    }
  };

  const load = useCallback(
    async (lookupNumber?: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const url = lookupNumber
          ? `/api/movement/van-arrivals?siteId=${siteId}&number=${encodeURIComponent(lookupNumber)}`
          : `/api/movement/van-arrivals?siteId=${siteId}`;
        const res = await apiFetch<{
          transfer: VanTransfer | null;
          pendingTransfers: VanTransfer[];
        }>(url);
        setPendingList(res.pendingTransfers);
        hydrateTransfer(res.transfer);
      } catch (err) {
        if (err instanceof ClientApiError && err.isConnectionLost) {
          setView("CONNECTION_LOST");
        }
      } finally {
        setLoading(false);
      }
    },
    [siteId]
  );

  useEffect(() => {
    load();
  }, [load]);

  const shortageDetails = (transfer?.items || [])
    .map((it) => {
      const arrived = arrivedMap[it.id] ?? it.sentQty;
      const evalRes = evaluateTransferShortage(it.sentQty, arrived);
      return {
        item: it,
        arrived,
        ...evalRes,
      };
    })
    .filter((d) => d.shortageQty > 0);

  const requiresNote = shortageDetails.some((d) => d.requiresManagerNote);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transfer) return;
    setErrorMsg(null);

    if (requiresNote && !managerNote.trim()) {
      setErrorMsg("Shortage exceeds 2%. Add a manager's note before confirming.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        result: {
          transferNumber: string;
          totalReceivedUnits: number;
          shortfallTotal: number;
          shortageSummary: string;
        };
      }>("/api/movement/van-arrivals", {
        method: "POST",
        body: JSON.stringify({
          siteId,
          transferId: transfer.id,
          managerNote,
          items: transfer.items.map((it) => ({
            transferItemId: it.id,
            arrivedQty: arrivedMap[it.id] ?? 0,
          })),
        }),
      });
      setReceivedResult(res.result);
      setView("SUCCESS");
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.isConnectionLost) {
          setView("CONNECTION_LOST");
        } else {
          setErrorMsg(err.message);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "CONNECTION_LOST") {
    return (
      <ConnectionLostView
        pageTitle="Receive from the van"
        onRetry={() => {
          setView("FORM");
          load();
        }}
      />
    );
  }

  if (view === "SUCCESS" && receivedResult) {
    return (
      <div>
        <PageHeader title="Receive from the van" />
        <StateCard
          variant="success"
          title={`${receivedResult.transferNumber} received`}
          description={
            receivedResult.shortfallTotal > 0
              ? `${receivedResult.totalReceivedUnits} units added. ${receivedResult.shortfallTotal} short, with your note. It stays open until closed.`
              : `${receivedResult.totalReceivedUnits} units added to store stock.`
          }
          actions={
            <Button
              onClick={() => {
                setManagerNote("");
                setView("FORM");
                load();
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
        title="Receive from the van"
        subtitle="Record what actually arrived"
      />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-full max-w-xs">
          <FieldLabel htmlFor="van-tr-num">Transfer number (scan)</FieldLabel>
          <Input
            id="van-tr-num"
            value={transferNumberInput}
            onChange={(e) => setTransferNumberInput(e.target.value)}
            placeholder="e.g. TR-0087"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => load(transferNumberInput)}
        >
          Find transfer
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setScannerOpen(true)}
        >
          <Camera className="h-4 w-4" />
          Scan
        </Button>
      </div>

      {loading ? (
        <SkeletonRows count={3} />
      ) : !transfer ? (
        <Banner tone="success">
          {pendingList.length === 0
            ? "No transfers on the van for this store right now."
            : "Transfer not found for this store."}
        </Banner>
      ) : (
        <form onSubmit={handleConfirm} className="space-y-5">
          <p className="text-[13px] text-[#68747A]">
            From {transfer.fromSite.name} · Sent{" "}
            {formatDateTimeCompact(transfer.sentAt)} · Status:{" "}
            <strong className="text-[#20272B]">
              {transfer.status === "ON_THE_VAN" ? "On the van" : transfer.status}
            </strong>
          </p>

          <TableCard>
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3">Sent</th>
                  <th className="px-4 py-3 w-32">Arrived</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {transfer.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-2.5">{item.medicine.name}</td>
                    <td className="px-4 py-2.5">{item.batch.batchNumber}</td>
                    <td className="px-4 py-2.5">
                      {formatDateShort(item.batch.expiryDate)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{item.sentQty}</td>
                    <td className="px-4 py-2.5">
                      <Input
                        type="number"
                        min={0}
                        max={item.sentQty}
                        value={arrivedMap[item.id] ?? item.sentQty}
                        onChange={(e) => {
                          setArrivedMap({
                            ...arrivedMap,
                            [item.id]: Math.max(0, Number(e.target.value) || 0),
                          });
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>

          {requiresNote && (
            <Banner tone="warning">
              {shortageDetails
                .filter((d) => d.requiresManagerNote)
                .map(
                  (d) =>
                    `${d.item.medicine.name.split(" ")[0]} is short by ${d.shortageQty} (${Math.round(d.shortagePct)}%). Above 2%, so the manager must add a note.`
                )
                .join(" ")}
            </Banner>
          )}

          {errorMsg && <Banner tone="danger">{errorMsg}</Banner>}

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full max-w-lg">
              <FieldLabel htmlFor="van-note">Manager&apos;s note</FieldLabel>
              <Input
                id="van-note"
                value={managerNote}
                onChange={(e) => setManagerNote(e.target.value)}
                placeholder={
                  requiresNote
                    ? "Required note explaining shortage"
                    : "Optional delivery remarks"
                }
                required={requiresNote}
              />
            </div>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Confirming..." : "Confirm received"}
            </Button>
          </div>
        </form>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Scan transfer note barcode"
        onDetected={(code) => {
          setTransferNumberInput(code);
          load(code);
        }}
      />
    </div>
  );
}
