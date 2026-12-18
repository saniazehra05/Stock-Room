"use client";

import React, { useCallback, useEffect, useState } from "react";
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
import { formatDateDDMMYYYY, formatDateShort, formatRs } from "@/lib/format";
import { useToast } from "@/components/ui/ToastProvider";

interface ExpiringRow {
  balanceId: string;
  siteId: string;
  siteName: string;
  medicineId: string;
  medicineName: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  cost: number;
  returnBlocked: boolean;
}

interface SupplierReturnRecord {
  id: string;
  returnNumber: string;
  status: "ON_RETURN" | "CONFIRMED_RETURNED";
  returnDate: string;
  totalCost: string | number;
  supplier: { name: string; address: string };
  items: {
    id: string;
    quantity: number;
    cost: string | number;
    site: { name: string };
    medicine: { name: string };
    batch: { batchNumber: string; expiryDate: string };
  }[];
}

export function ExpiringClient() {
  const { showToast } = useToast();
  const [suppliers, setSuppliers] = useState<
    { id: string; name: string; address: string; returnWindowDays: number }[]
  >([]);
  const [supplierId, setSupplierId] = useState("");
  const [asOnDate, setAsOnDate] = useState("2026-12-16");
  const [windowDays, setWindowDays] = useState(60);
  const [rows, setRows] = useState<ExpiringRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [returns, setReturns] = useState<SupplierReturnRecord[]>([]);
  const [organization, setOrganization] = useState<{
    name: string;
    address: string;
    phone: string;
    dlNumber: string;
    gstin: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [view, setView] = useState<"LIST" | "RETURNED_SUCCESS" | "PRINT_RETURN">(
    "LIST"
  );
  const [activeReturn, setActiveReturn] = useState<SupplierReturnRecord | null>(
    null
  );

  const load = useCallback(
    async (suppId?: string, dateVal?: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (suppId) params.set("supplierId", suppId);
        if (dateVal) params.set("asOnDate", dateVal);
        const res = await apiFetch<{
          suppliers: {
            id: string;
            name: string;
            address: string;
            returnWindowDays: number;
          }[];
          selectedSupplier: { id: string; returnWindowDays: number } | null;
          windowDays: number;
          rows: ExpiringRow[];
          returns: SupplierReturnRecord[];
          organization: typeof organization;
        }>(`/api/control/expiring?${params.toString()}`);

        setSuppliers(res.suppliers);
        if (!suppId && res.selectedSupplier) {
          setSupplierId(res.selectedSupplier.id);
        }
        setWindowDays(res.windowDays);
        setRows(res.rows);
        setSelectedIds(new Set(res.rows.filter((r) => !r.returnBlocked).map((r) => r.balanceId)));
        setReturns(res.returns);
        setOrganization(res.organization);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    load(supplierId || undefined, asOnDate);
  }, [supplierId, asOnDate, load]);

  const totalSelectedCost = rows
    .filter((r) => selectedIds.has(r.balanceId))
    .reduce((sum, r) => sum + r.cost, 0);

  const handlePutOnReturn = async () => {
    setErrorMsg(null);
    const selectedRows = rows.filter(
      (r) => selectedIds.has(r.balanceId) && !r.returnBlocked
    );
    if (selectedRows.length === 0) {
      setErrorMsg("Select at least one unblocked batch to put on return.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ supplierReturn: SupplierReturnRecord }>(
        "/api/control/expiring",
        {
          method: "POST",
          body: JSON.stringify({
            action: "PUT_ON_RETURN",
            supplierId,
            items: selectedRows.map((r) => ({
              siteId: r.siteId,
              batchId: r.batchId,
            })),
          }),
        }
      );
      setActiveReturn(res.supplierReturn);
      setView("RETURNED_SUCCESS");
      await load(supplierId, asOnDate);
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not create supplier return."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReturned = async () => {
    const pendingReturn = returns.find((r) => r.status === "ON_RETURN");
    if (!pendingReturn) {
      showToast("Put batches on return first before confirming returned.", "warning");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch("/api/control/expiring", {
        method: "POST",
        body: JSON.stringify({
          action: "CONFIRM_RETURNED",
          supplierReturnId: pendingReturn.id,
        }),
      });
      showToast(`Confirmed ${pendingReturn.returnNumber} returned to supplier.`);
      await load(supplierId, asOnDate);
    } catch (err) {
      showToast(
        err instanceof ClientApiError ? err.message : "Could not confirm return.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "RETURNED_SUCCESS") {
    return (
      <div>
        <PageHeader title="Expiring soon" />
        <StateCard
          variant="success"
          title="Put on return"
          description="These batches are now blocked from issue and transfer."
          actions={
            <>
              <Button onClick={() => setView("PRINT_RETURN")}>
                Print return list
              </Button>
              <Button variant="outline" onClick={() => setView("LIST")}>
                Back
              </Button>
            </>
          }
        />
      </div>
    );
  }

  if (view === "PRINT_RETURN") {
    const supp = suppliers.find((s) => s.id === supplierId);
    const printRows =
      activeReturn?.items.map((it) => ({
        medicineName: it.medicine.name,
        batchNumber: it.batch.batchNumber,
        expiryDate: it.batch.expiryDate,
        siteName: it.site.name,
        quantity: it.quantity,
        cost: Number(it.cost),
      })) ||
      rows.filter((r) => selectedIds.has(r.balanceId));

    const printTotal = printRows.reduce((s, r) => s + r.cost, 0);

    return (
      <div>
        <div className="no-print mb-5 flex items-center justify-between">
          <Button variant="outline" onClick={() => setView("LIST")}>
            Back to expiring list
          </Button>
          <Button onClick={() => window.print()}>Print return list</Button>
        </div>

        <div className="print-sheet mx-auto max-w-[780px] rounded-[6px] border border-[#D8DEDF] bg-white p-8 text-[#111111]">
          <div className="text-center mb-5">
            <h1 className="font-heading text-[22px] font-bold tracking-wide">
              {(organization?.name || "GREENKETTLE PHARMACY GROUP").toUpperCase()}
            </h1>
            <p className="mt-1 text-[11.5px] text-[#4B555A]">
              {organization?.address || "Warehouse: Plot 14, MIDC Satpur, Nashik 422007"} | Tel:{" "}
              {organization?.phone || "0253-XXXXXXX"}
            </p>
            <p className="text-[11.5px] text-[#4B555A]">
              D.L. No. {organization?.dlNumber || "20B / 21B: MH-NSK-XXXXXX"} | GSTIN:{" "}
              {organization?.gstin || "27XXXXX0000X1ZX"}
            </p>
            <h2 className="mt-3 font-heading text-[16px] font-bold">
              RETURN TO SUPPLIER LIST
            </h2>
          </div>

          <div className="mb-4 text-[13px] leading-relaxed">
            <div>
              <strong>Supplier:</strong> {supp?.name || "Sample Distributors"}
            </div>
            <div>
              <strong>Address:</strong> {supp?.address || "Plot 8, MIDC Ambad, Nashik"}
            </div>
            <div>
              <strong>Date:</strong> {formatDateDDMMYYYY(asOnDate)}
            </div>
          </div>

          <table className="w-full border-collapse border border-[#20272B] text-[13px]">
            <thead>
              <tr className="bg-[#F5F7F7]">
                <th className="border border-[#20272B] px-3 py-2 text-left">Item</th>
                <th className="border border-[#20272B] px-3 py-2 text-left">Batch</th>
                <th className="border border-[#20272B] px-3 py-2 text-left">Expiry</th>
                <th className="border border-[#20272B] px-3 py-2 text-left">Site</th>
                <th className="border border-[#20272B] px-3 py-2 text-left">Qty</th>
                <th className="border border-[#20272B] px-3 py-2 text-left">Cost (Rs.)</th>
              </tr>
            </thead>
            <tbody>
              {printRows.map((r, idx) => (
                <tr key={idx}>
                  <td className="border border-[#20272B] px-3 py-2">{r.medicineName}</td>
                  <td className="border border-[#20272B] px-3 py-2">{r.batchNumber}</td>
                  <td className="border border-[#20272B] px-3 py-2">
                    {formatDateShort(r.expiryDate)}
                  </td>
                  <td className="border border-[#20272B] px-3 py-2">{r.siteName}</td>
                  <td className="border border-[#20272B] px-3 py-2 tabular-nums">
                    {r.quantity}
                  </td>
                  <td className="border border-[#20272B] px-3 py-2 tabular-nums">
                    {formatRs(r.cost, false)}
                  </td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="border border-[#20272B] px-3 py-2" colSpan={4}>
                  Total
                </td>
                <td className="border border-[#20272B] px-3 py-2"></td>
                <td className="border border-[#20272B] px-3 py-2 tabular-nums">
                  {formatRs(printTotal, false)}
                </td>
              </tr>
            </tbody>
          </table>

          <div className="mt-20 flex items-center justify-between text-[12.5px]">
            <div>Prepared by: ______________________</div>
            <div>Approved by: ______________________</div>
          </div>
        </div>
      </div>
    );
  }

  const hasOpenReturn = returns.some((r) => r.status === "ON_RETURN");

  return (
    <div>
      <PageHeader
        title="Expiring soon"
        subtitle={`Return to supplier within ${windowDays} days`}
      />

      <div className="mb-5 grid grid-cols-1 gap-4 md:grid-cols-2 max-w-2xl">
        <div>
          <FieldLabel htmlFor="exp-supplier">Supplier</FieldLabel>
          <Select
            id="exp-supplier"
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
          >
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <FieldLabel htmlFor="exp-date">As on date</FieldLabel>
          <Input
            id="exp-date"
            type="date"
            value={asOnDate}
            onChange={(e) => setAsOnDate(e.target.value)}
          />
        </div>
      </div>

      {errorMsg && (
        <Banner tone="danger" className="mb-4">
          {errorMsg}
        </Banner>
      )}

      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <div className="space-y-4">
          <TableCard>
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3 w-10"></th>
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3">Place</th>
                  <th className="px-4 py-3">Quantity</th>
                  <th className="px-4 py-3">Cost (Rs.)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-4 text-[#68747A]">
                      No batches expiring within the selected supplier return window.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.balanceId} className="hover:bg-[#FAFBFB]">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(r.balanceId)}
                          disabled={r.returnBlocked}
                          onChange={(e) => {
                            const next = new Set(selectedIds);
                            if (e.target.checked) next.add(r.balanceId);
                            else next.delete(r.balanceId);
                            setSelectedIds(next);
                          }}
                          aria-label={`Select ${r.medicineName} ${r.batchNumber}`}
                        />
                      </td>
                      <td className="px-4 py-3">
                        {r.medicineName}
                        {r.returnBlocked && (
                          <span className="ml-2 text-xs font-medium text-[#A66B12]">
                            (On return · blocked)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">{r.batchNumber}</td>
                      <td className="px-4 py-3">{formatDateShort(r.expiryDate)}</td>
                      <td className="px-4 py-3">{r.siteName}</td>
                      <td className="px-4 py-3 tabular-nums">{r.quantity}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {formatRs(r.cost, false)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </TableCard>

          <Banner tone="warning">
            Total cost: {formatRs(totalSelectedCost)}. Items put on a return are blocked from issue and transfer.
          </Banner>

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              onClick={handlePutOnReturn}
              disabled={submitting || rows.every((r) => r.returnBlocked)}
            >
              Put on return
            </Button>
            <Button
              type="button"
              variant="outline-primary"
              onClick={() => {
                setActiveReturn(null);
                setView("PRINT_RETURN");
              }}
            >
              Print list
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!hasOpenReturn || submitting}
              onClick={handleConfirmReturned}
            >
              Confirm returned
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
