"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RoleCode } from "@prisma/client";
import { Trash2 } from "lucide-react";
import {
  Banner,
  Button,
  Input,
  PageHeader,
  Select,
  SkeletonRows,
  StateCard,
  StatusBadge,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatDateDayMonth, formatNumber } from "@/lib/format";

interface MedicineStockInfo {
  id: string;
  name: string;
  unitLabel: string;
  storeQty: number;
  warehouseQty: number;
}

interface RequestRecord {
  id: string;
  requestNumber: string;
  status: string;
  notes: string | null;
  createdAt: string;
  fromSite: { id: string; name: string };
  requestedBy: { fullName: string };
  items: {
    id: string;
    medicineId: string;
    medicine: { name: string };
    requestedQty: number;
  }[];
}

export function RequestsClient({
  userRole,
  siteId,
}: {
  userRole: RoleCode;
  siteId: string;
}) {
  const isWarehouseOrAdmin =
    userRole === RoleCode.ADMINISTRATOR || userRole === RoleCode.WAREHOUSE_MANAGER;

  const [medicines, setMedicines] = useState<MedicineStockInfo[]>([]);
  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [lines, setLines] = useState<{ medicineId: string; requestedQty: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [view, setView] = useState<"MAIN" | "SENT">("MAIN");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        medicines: MedicineStockInfo[];
        requests: RequestRecord[];
      }>(`/api/movement/requests?siteId=${siteId}`);
      setMedicines(res.medicines);
      setRequests(res.requests);
      if (lines.length === 0 && res.medicines.length > 0 && !isWarehouseOrAdmin) {
        const para = res.medicines.find((m) => m.name.includes("Paracetamol"));
        const ors = res.medicines.find((m) => m.name.includes("ORS"));
        const initial = [];
        if (para) initial.push({ medicineId: para.id, requestedQty: 500 });
        if (ors) initial.push({ medicineId: ors.id, requestedQty: 100 });
        if (initial.length === 0) {
          initial.push({ medicineId: res.medicines[0].id, requestedQty: 50 });
        }
        setLines(initial);
      }
    } finally {
      setLoading(false);
    }
  }, [siteId, isWarehouseOrAdmin, lines.length]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddMedicine = () => {
    const unused =
      medicines.find((m) => !lines.some((l) => l.medicineId === m.id)) ||
      medicines[0];
    if (!unused) return;
    setLines([...lines, { medicineId: unused.id, requestedQty: 50 }]);
  };

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (lines.length === 0) {
      setErrorMsg("Add at least one medicine.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch("/api/movement/requests", {
        method: "POST",
        body: JSON.stringify({
          fromSiteId: siteId,
          items: lines,
        }),
      });
      setView("SENT");
      await load();
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not send request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "SENT") {
    return (
      <div>
        <PageHeader title="Request stock" />
        <StateCard
          variant="success"
          title="Request sent"
          description="The warehouse can now see it."
          actions={
            <Button
              onClick={() => {
                setView("MAIN");
              }}
            >
              New request
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={isWarehouseOrAdmin ? "Store stock requests" : "Request stock"}
        subtitle={
          isWarehouseOrAdmin
            ? "Submitted store requests waiting for dispatch"
            : "Ask the warehouse"
        }
        actions={
          !isWarehouseOrAdmin && (
            <>
              <Button type="button" variant="outline" onClick={handleAddMedicine}>
                Add medicine
              </Button>
              <Button type="submit" form="request-form" disabled={submitting}>
                {submitting ? "Sending..." : "Send request"}
              </Button>
            </>
          )
        }
      />

      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <div className="space-y-8">
          {!isWarehouseOrAdmin && (
            <form id="request-form" onSubmit={handleSendRequest} className="space-y-4">
              {errorMsg && <Banner tone="danger">{errorMsg}</Banner>}
              <TableCard>
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                      <th className="px-4 py-3">Medicine</th>
                      <th className="px-4 py-3">In your store</th>
                      <th className="px-4 py-3">Warehouse has</th>
                      <th className="px-4 py-3 w-36">You want</th>
                      <th className="px-4 py-3 w-12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EAEB]">
                    {lines.map((line, idx) => {
                      const med = medicines.find((m) => m.id === line.medicineId);
                      return (
                        <tr key={idx}>
                          <td className="px-4 py-2.5">
                            <Select
                              value={line.medicineId}
                              onChange={(e) => {
                                const next = [...lines];
                                next[idx].medicineId = e.target.value;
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
                            {formatNumber(med?.storeQty ?? 0)}
                          </td>
                          <td className="px-4 py-2.5 tabular-nums">
                            {formatNumber(med?.warehouseQty ?? 0)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Input
                              type="number"
                              min={1}
                              value={line.requestedQty}
                              onChange={(e) => {
                                const next = [...lines];
                                next[idx].requestedQty = Math.max(
                                  1,
                                  Number(e.target.value) || 1
                                );
                                setLines(next);
                              }}
                            />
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
                      );
                    })}
                  </tbody>
                </table>
              </TableCard>
            </form>
          )}

          {requests.length > 0 && (
            <div>
              <h2 className="mb-3 font-heading text-base font-bold text-[#20272B]">
                Submitted requests
              </h2>
              <TableCard>
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                      <th className="px-4 py-3">Request</th>
                      <th className="px-4 py-3">Store</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Items</th>
                      <th className="px-4 py-3">Status</th>
                      {isWarehouseOrAdmin && (
                        <th className="px-4 py-3 text-right">Action</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EAEB]">
                    {requests.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-medium">{r.requestNumber}</td>
                        <td className="px-4 py-3">{r.fromSite.name}</td>
                        <td className="px-4 py-3">{formatDateDayMonth(r.createdAt)}</td>
                        <td className="px-4 py-3 text-xs text-[#68747A]">
                          {r.items
                            .map((i) => `${i.medicine.name} (${i.requestedQty})`)
                            .join(", ")}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            tone={r.status === "DISPATCHED" ? "success" : "warning"}
                          >
                            {r.status}
                          </StatusBadge>
                        </td>
                        {isWarehouseOrAdmin && (
                          <td className="px-4 py-3 text-right">
                            {r.status === "SUBMITTED" ? (
                              <Link href={`/movement/dispatch?requestId=${r.id}`}>
                                <Button size="sm">Dispatch</Button>
                              </Link>
                            ) : (
                              <span className="text-xs text-[#68747A]">Sent</span>
                            )}
                          </td>
                        )}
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
