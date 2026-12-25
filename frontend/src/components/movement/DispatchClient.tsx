"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import {
  Banner,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  SkeletonRows,
  StateCard,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatDateShort } from "@/lib/format";
import { allocateFefoBatches } from "@/lib/business-rules";
import {
  ConcurrencyConflictView,
  ConnectionLostView,
} from "@/components/ui/StateViews";

interface WarehouseBatch {
  batchId: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  availableQty: number;
}

interface StoreOption {
  id: string;
  name: string;
}

interface MedOption {
  id: string;
  name: string;
}

interface SubmittedRequest {
  id: string;
  requestNumber: string;
  fromSiteId: string;
  fromSite: { name: string };
  items: { medicineId: string; requestedQty: number }[];
}

interface DispatchLine {
  medicineId: string;
  requestedQty: number;
  sendQty: number;
}

export function DispatchClient() {
  const searchParams = useSearchParams();
  const requestIdParam = searchParams.get("requestId");

  const [warehouseId, setWarehouseId] = useState("");
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [medicines, setMedicines] = useState<MedOption[]>([]);
  const [batches, setBatches] = useState<WarehouseBatch[]>([]);
  const [requests, setRequests] = useState<SubmittedRequest[]>([]);

  const [toSiteId, setToSiteId] = useState("");
  const [linkedRequestId, setLinkedRequestId] = useState<string>("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [driverName, setDriverName] = useState("");
  const [lines, setLines] = useState<DispatchLine[]>([]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [view, setView] = useState<
    "FORM" | "SUCCESS" | "CONFLICT" | "CONNECTION_LOST"
  >("FORM");
  const [dispatchedResult, setDispatchedResult] = useState<{
    transferId: string;
    transferNumber: string;
    toSiteName: string;
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `disp-${Date.now()}`);

  const buildDefaultLine = useCallback(
    (medicineId: string, requestedQty: number): DispatchLine => ({
      medicineId,
      requestedQty,
      sendQty: requestedQty,
    }),
    []
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        warehouse: { id: string } | null;
        stores: StoreOption[];
        submittedRequests: SubmittedRequest[];
        medicines: MedOption[];
        warehouseBatches: WarehouseBatch[];
      }>("/api/movement/dispatch");

      setWarehouseId(res.warehouse?.id || "");
      setStores(res.stores);
      setRequests(res.submittedRequests);
      setMedicines(res.medicines);
      setBatches(res.warehouseBatches);

      if (requestIdParam) {
        const req = res.submittedRequests.find((r) => r.id === requestIdParam);
        if (req) {
          setLinkedRequestId(req.id);
          setToSiteId(req.fromSiteId);
          setLines(
            req.items.map((it) =>
              buildDefaultLine(it.medicineId, it.requestedQty)
            )
          );
          return;
        }
      }

      const nashik = res.stores.find((s) => s.name === "Nashik Road") || res.stores[0];
      if (nashik && !toSiteId) setToSiteId(nashik.id);

      if (lines.length === 0 && res.medicines.length > 0) {
        const para = res.medicines.find((m) => m.name.includes("Paracetamol"));
        const ors = res.medicines.find((m) => m.name.includes("ORS"));
        const initial: DispatchLine[] = [];
        if (para) initial.push(buildDefaultLine(para.id, 200));
        if (ors) initial.push(buildDefaultLine(ors.id, 50));
        setLines(initial);
      }
    } catch (err) {
      if (err instanceof ClientApiError && err.isConnectionLost) {
        setView("CONNECTION_LOST");
      }
    } finally {
      setLoading(false);
    }
  }, [requestIdParam, buildDefaultLine, toSiteId, lines.length]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!toSiteId || lines.length === 0) {
      setErrorMsg("Select a destination store and at least one medicine.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        result: {
          transferId: string;
          transferNumber: string;
          toSiteName: string;
        };
      }>("/api/movement/dispatch", {
        method: "POST",
        body: JSON.stringify({
          fromSiteId: warehouseId,
          toSiteId,
          stockRequestId: linkedRequestId || undefined,
          vehicleNumber,
          driverName,
          idempotencyKey,
          items: lines.map((l) => ({
            medicineId: l.medicineId,
            sendQty: l.sendQty,
          })),
        }),
      });
      setDispatchedResult(res.result);
      setView("SUCCESS");
    } catch (err) {
      if (err instanceof ClientApiError) {
        if (err.isConnectionLost) {
          setView("CONNECTION_LOST");
        } else if (err.code === "CONCURRENCY_CONFLICT") {
          setView("CONFLICT");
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
        pageTitle="Dispatch"
        onRetry={() => {
          setView("FORM");
          load();
        }}
      />
    );
  }

  if (view === "CONFLICT") {
    return (
      <ConcurrencyConflictView
        pageTitle="Dispatch"
        onShowNewFigures={() => {
          setView("FORM");
          load();
        }}
      />
    );
  }

  if (view === "SUCCESS" && dispatchedResult) {
    return (
      <div>
        <PageHeader title="Dispatch" />
        <StateCard
          variant="success"
          title={`${dispatchedResult.transferNumber} is on the van`}
          description={`Stock shows as in transit until ${dispatchedResult.toSiteName} receives it.`}
          actions={
            <>
              <Link href={`/movement/transfers/${dispatchedResult.transferId}/note`}>
                <Button>Print transfer note</Button>
              </Link>
              <Link href="/movement/transfers">
                <Button variant="outline">View transfers</Button>
              </Link>
            </>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Send stock on the van"
        subtitle="Oldest-expiry stock is allocated automatically"
        actions={
          <Button type="submit" form="dispatch-form" disabled={submitting}>
            {submitting ? "Dispatching..." : "Dispatch and print note"}
          </Button>
        }
      />

      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <form id="dispatch-form" onSubmit={handleDispatch} className="space-y-5">
          {errorMsg && <Banner tone="danger">{errorMsg}</Banner>}

          {requests.length > 0 && (
            <div className="max-w-md">
              <FieldLabel htmlFor="load-request">
                Load from submitted store request (optional)
              </FieldLabel>
              <Select
                id="load-request"
                value={linkedRequestId}
                onChange={(e) => {
                  const id = e.target.value;
                  setLinkedRequestId(id);
                  const req = requests.find((r) => r.id === id);
                  if (req) {
                    setToSiteId(req.fromSiteId);
                    setLines(
                      req.items.map((it) =>
                        buildDefaultLine(it.medicineId, it.requestedQty)
                      )
                    );
                  }
                }}
              >
                <option value="">Manual dispatch</option>
                {requests.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.requestNumber} · {r.fromSite.name} ({r.items.length} items)
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <FieldLabel htmlFor="disp-to">Send to</FieldLabel>
              <Select
                id="disp-to"
                value={toSiteId}
                onChange={(e) => setToSiteId(e.target.value)}
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="disp-vehicle">Vehicle number</FieldLabel>
              <Input
                id="disp-vehicle"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="MH-15-GK-4021"
              />
            </div>
            <div>
              <FieldLabel htmlFor="disp-driver">Driver</FieldLabel>
              <Input
                id="disp-driver"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Driver name"
              />
            </div>
          </div>

          <TableCard>
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3 w-32">Store asked for</th>
                  <th className="px-4 py-3 w-32">Send</th>
                  <th className="px-4 py-3">Automatic FEFO batch allocation</th>
                  <th className="px-4 py-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {lines.map((line, idx) => {
                  const medBatches = batches.filter(
                    (b) => b.medicineId === line.medicineId
                  );
                  const allocation = allocateFefoBatches(
                    medBatches.map((batch) => ({
                      batchId: batch.batchId,
                      batchNumber: batch.batchNumber,
                      expiryDate: new Date(batch.expiryDate),
                      rackCode: null,
                      availableQty: batch.availableQty,
                      returnBlocked: false,
                    })),
                    line.sendQty
                  );

                  return (
                    <React.Fragment key={idx}>
                      <tr>
                        <td className="px-4 py-2.5">
                          <Select
                            value={line.medicineId}
                            onChange={(e) => {
                              const next = [...lines];
                              next[idx] = buildDefaultLine(
                                e.target.value,
                                line.sendQty
                              );
                              setLines(next);
                            }}
                          >
                            {medicines.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">
                          {line.requestedQty}
                        </td>
                        <td className="px-4 py-2.5">
                          <Input
                            type="number"
                            min={1}
                            value={line.sendQty}
                            onChange={(e) => {
                              const next = [...lines];
                              next[idx].sendQty = Math.max(
                                1,
                                Number(e.target.value) || 1
                              );
                              setLines(next);
                            }}
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          {allocation.allocations.length > 0 ? (
                            <div>
                              {allocation.allocations.map((batch) => (
                                <div key={batch.batchId}>
                                  {batch.batchNumber} · {batch.takeQty} units ·{" "}
                                  {formatDateShort(batch.expiryDate.toISOString())}
                                </div>
                              ))}
                              {allocation.shortfall > 0 && (
                                <div className="text-[#B33D3D]">
                                  Short by {allocation.shortfall}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span>No available stock</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setLines(lines.filter((_, i) => i !== idx))
                            }
                            className="text-[#68747A] hover:text-[#B33D3D]"
                            aria-label="Remove line"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </TableCard>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const m = medicines[0];
              if (!m) return;
              setLines([...lines, buildDefaultLine(m.id, 10)]);
              setIdempotencyKey(`disp-${Date.now()}`);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Add medicine
          </Button>
        </form>
      )}
    </div>
  );
}
