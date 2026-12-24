"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import {
  Banner,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  SkeletonRows,
  StateCard,
  StatusBadge,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { formatDateDDMMYYYY, formatNumber, formatRs } from "@/lib/format";

interface PackOption {
  id: string;
  packName: string;
  unitsInPack: number;
  defaultCostPerPack: string | number;
}

interface MedicineOption {
  id: string;
  name: string;
  packSizes: PackOption[];
}

interface SupplierOption {
  id: string;
  name: string;
}

interface SiteOption {
  id: string;
  name: string;
  type: "WAREHOUSE" | "STORE";
}

interface OrderRow {
  id: string;
  orderNumber: string;
  orderDate: string;
  status: string;
  totalAmount: string | number;
  supplier: { name: string };
  deliverySite: { name: string };
  items: {
    id: string;
    medicine: { name: string };
    packName: string;
    packsOrdered: number;
    unitsOrdered: number;
    unitsReceived: number;
    costPerPack: string | number;
    lineTotal: string | number;
  }[];
}

interface DraftLine {
  medicineId: string;
  packSizeId: string;
  packName: string;
  unitsInPack: number;
  packsOrdered: number;
  costPerPack: number;
}

export function OrdersClient() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [sites, setSites] = useState<SiteOption[]>([]);
  const [medicines, setMedicines] = useState<MedicineOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"NEW" | "LIST" | "SAVED" | "PRINT">("NEW");
  const [selectedPrintOrder, setSelectedPrintOrder] = useState<OrderRow | null>(null);

  const [supplierId, setSupplierId] = useState("");
  const [deliverySiteId, setDeliverySiteId] = useState("");
  const [orderDate, setOrderDate] = useState("2026-12-16");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savedOrder, setSavedOrder] = useState<{
    orderNumber: string;
    totalAmount: number;
  } | null>(null);

  const initDefaults = useCallback(
    (meds: MedicineOption[], supps: SupplierOption[], siteList: SiteOption[]) => {
      if (!supplierId && supps[0]) {
        const sd = supps.find((s) => s.name === "Sample Distributors") || supps[0];
        setSupplierId(sd.id);
      }
      if (!deliverySiteId && siteList[0]) {
        const wh = siteList.find((s) => s.type === "WAREHOUSE") || siteList[0];
        setDeliverySiteId(wh.id);
      }
      if (lines.length === 0 && meds.length > 0) {
        const para = meds.find((m) => m.name.includes("Paracetamol"));
        const amox = meds.find((m) => m.name.includes("Amoxicillin"));
        const ors = meds.find((m) => m.name.includes("ORS"));
        const initial: DraftLine[] = [];
        for (const [m, packs] of [
          [para, 100],
          [amox, 50],
          [ors, 200],
        ] as [MedicineOption | undefined, number][]) {
          if (m && m.packSizes[0]) {
            initial.push({
              medicineId: m.id,
              packSizeId: m.packSizes[0].id,
              packName: m.packSizes[0].packName,
              unitsInPack: m.packSizes[0].unitsInPack,
              packsOrdered: packs,
              costPerPack: Number(m.packSizes[0].defaultCostPerPack),
            });
          }
        }
        if (initial.length > 0) setLines(initial);
      }
    },
    [supplierId, deliverySiteId, lines.length]
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        orders: OrderRow[];
        suppliers: SupplierOption[];
        sites: SiteOption[];
        medicines: MedicineOption[];
      }>("/api/movement/orders");
      setOrders(res.orders);
      setSuppliers(res.suppliers);
      setSites(res.sites);
      setMedicines(res.medicines);
      initDefaults(res.medicines, res.suppliers, res.sites);
    } finally {
      setLoading(false);
    }
  }, [initDefaults]);

  useEffect(() => {
    load();
  }, [load]);

  const orderTotal = lines.reduce(
    (sum, l) => sum + l.packsOrdered * l.costPerPack,
    0
  );

  const handleAddItem = () => {
    const m = medicines[0];
    if (!m || !m.packSizes[0]) return;
    setLines([
      ...lines,
      {
        medicineId: m.id,
        packSizeId: m.packSizes[0].id,
        packName: m.packSizes[0].packName,
        unitsInPack: m.packSizes[0].unitsInPack,
        packsOrdered: 10,
        costPerPack: Number(m.packSizes[0].defaultCostPerPack),
      },
    ]);
  };

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (lines.length === 0) {
      setErrorMsg("Add at least one medicine.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ order: OrderRow }>("/api/movement/orders", {
        method: "POST",
        body: JSON.stringify({
          supplierId,
          deliverySiteId,
          orderDate,
          items: lines,
        }),
      });
      setSavedOrder({
        orderNumber: res.order.orderNumber,
        totalAmount: Number(res.order.totalAmount),
      });
      setView("SAVED");
      await load();
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not save order."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "SAVED" && savedOrder) {
    return (
      <div>
        <PageHeader title="Purchase order" />
        <StateCard
          variant="success"
          title="Order saved"
          description={`Order total ${formatRs(savedOrder.totalAmount)}.`}
          actions={
            <>
              <Link href={`/movement/receive?po=${savedOrder.orderNumber}`}>
                <Button>Receive against it</Button>
              </Link>
              <Button
                variant="outline"
                onClick={() => {
                  setView("NEW");
                }}
              >
                New order
              </Button>
            </>
          }
        />
      </div>
    );
  }

  if (view === "PRINT" && selectedPrintOrder) {
    return (
      <div>
        <PageHeader
          title={`Purchase order ${selectedPrintOrder.orderNumber}`}
          actions={
            <>
              <Button onClick={() => window.print()}>Print purchase order</Button>
              <Button variant="outline" onClick={() => setView("LIST")}>
                Back
              </Button>
            </>
          }
        />
        <div className="print-sheet rounded-[8px] border border-[#D8DEDF] bg-white p-8">
          <div className="text-center border-b border-[#D8DEDF] pb-4 mb-5">
            <h2 className="font-heading text-xl font-bold">
              GREENKETTLE PHARMACY GROUP
            </h2>
            <p className="text-xs text-[#68747A]">
              Warehouse: Plot 14, MIDC Satpur, Nashik 422007 | D.L. No. 20B / 21B: MH-NSK-XXXXXX
            </p>
            <h3 className="mt-3 font-heading text-lg font-bold">PURCHASE ORDER</h3>
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm mb-5">
            <div>
              <strong>Order No.:</strong> {selectedPrintOrder.orderNumber}
              <br />
              <strong>Supplier:</strong> {selectedPrintOrder.supplier.name}
            </div>
            <div className="text-right">
              <strong>Order Date:</strong>{" "}
              {formatDateDDMMYYYY(selectedPrintOrder.orderDate)}
              <br />
              <strong>Deliver To:</strong> {selectedPrintOrder.deliverySite.name}
            </div>
          </div>
          <table className="w-full border-collapse border border-[#D8DEDF] text-sm">
            <thead>
              <tr className="bg-[#F0F2F4]">
                <th className="border border-[#D8DEDF] px-3 py-2 text-left">Medicine</th>
                <th className="border border-[#D8DEDF] px-3 py-2 text-left">Pack</th>
                <th className="border border-[#D8DEDF] px-3 py-2 text-right">Packs</th>
                <th className="border border-[#D8DEDF] px-3 py-2 text-right">Units</th>
                <th className="border border-[#D8DEDF] px-3 py-2 text-right">Cost/Pack</th>
                <th className="border border-[#D8DEDF] px-3 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {selectedPrintOrder.items.map((it) => (
                <tr key={it.id}>
                  <td className="border border-[#D8DEDF] px-3 py-2">
                    {it.medicine.name}
                  </td>
                  <td className="border border-[#D8DEDF] px-3 py-2">{it.packName}</td>
                  <td className="border border-[#D8DEDF] px-3 py-2 text-right tabular-nums">
                    {it.packsOrdered}
                  </td>
                  <td className="border border-[#D8DEDF] px-3 py-2 text-right tabular-nums">
                    {formatNumber(it.unitsOrdered)}
                  </td>
                  <td className="border border-[#D8DEDF] px-3 py-2 text-right tabular-nums">
                    {formatRs(it.costPerPack, false)}
                  </td>
                  <td className="border border-[#D8DEDF] px-3 py-2 text-right tabular-nums">
                    {formatRs(it.lineTotal, false)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 text-right font-bold text-base">
            Order total: {formatRs(selectedPrintOrder.totalAmount)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {view === "NEW" ? (
        <>
          <PageHeader
            title="New purchase order"
            subtitle="Order from a supplier"
            actions={
              <>
                <Button variant="outline" onClick={() => setView("LIST")}>
                  All orders ({orders.length})
                </Button>
                <Button type="button" variant="outline" onClick={handleAddItem}>
                  Add item
                </Button>
                <Button type="submit" form="po-form" disabled={submitting}>
                  {submitting ? "Saving..." : "Save order"}
                </Button>
              </>
            }
          />

          {loading ? (
            <SkeletonRows count={4} />
          ) : (
            <form id="po-form" onSubmit={handleSaveOrder} className="space-y-5">
              {errorMsg && <Banner tone="danger">{errorMsg}</Banner>}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <FieldLabel htmlFor="po-supplier">Supplier</FieldLabel>
                  <Select
                    id="po-supplier"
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
                  <FieldLabel htmlFor="po-site">Deliver to</FieldLabel>
                  <Select
                    id="po-site"
                    value={deliverySiteId}
                    onChange={(e) => setDeliverySiteId(e.target.value)}
                  >
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <FieldLabel htmlFor="po-date">Order date</FieldLabel>
                  <Input
                    id="po-date"
                    type="date"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <TableCard>
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                      <th className="px-4 py-3">Medicine</th>
                      <th className="px-4 py-3">Pack</th>
                      <th className="px-4 py-3 w-28">Packs</th>
                      <th className="px-4 py-3 w-28">Units</th>
                      <th className="px-4 py-3 w-36">Cost per pack (Rs.)</th>
                      <th className="px-4 py-3 w-12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EAEB]">
                    {lines.map((line, idx) => {
                      const med = medicines.find((m) => m.id === line.medicineId);
                      const units = line.packsOrdered * line.unitsInPack;
                      return (
                        <tr key={idx}>
                          <td className="px-4 py-2.5">
                            <Select
                              value={line.medicineId}
                              onChange={(e) => {
                                const newMed = medicines.find(
                                  (m) => m.id === e.target.value
                                );
                                if (!newMed) return;
                                const pack = newMed.packSizes[0];
                                const next = [...lines];
                                next[idx] = {
                                  ...next[idx],
                                  medicineId: newMed.id,
                                  packSizeId: pack?.id || "",
                                  packName: pack?.packName || "Unit",
                                  unitsInPack: pack?.unitsInPack || 1,
                                  costPerPack: Number(pack?.defaultCostPerPack || 0),
                                };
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
                          <td className="px-4 py-2.5">
                            <Select
                              value={line.packSizeId}
                              onChange={(e) => {
                                const pack = med?.packSizes.find(
                                  (p) => p.id === e.target.value
                                );
                                if (!pack) return;
                                const next = [...lines];
                                next[idx] = {
                                  ...next[idx],
                                  packSizeId: pack.id,
                                  packName: pack.packName,
                                  unitsInPack: pack.unitsInPack,
                                  costPerPack: Number(pack.defaultCostPerPack),
                                };
                                setLines(next);
                              }}
                            >
                              {med?.packSizes.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.packName}
                                </option>
                              ))}
                            </Select>
                          </td>
                          <td className="px-4 py-2.5">
                            <Input
                              type="number"
                              min={1}
                              value={line.packsOrdered}
                              onChange={(e) => {
                                const next = [...lines];
                                next[idx].packsOrdered = Math.max(
                                  1,
                                  Number(e.target.value) || 1
                                );
                                setLines(next);
                              }}
                            />
                          </td>
                          <td className="px-4 py-2.5 tabular-nums text-[#20272B]">
                            {formatNumber(units)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Input
                              type="number"
                              step="0.01"
                              min={0}
                              value={line.costPerPack}
                              onChange={(e) => {
                                const next = [...lines];
                                next[idx].costPerPack = Number(e.target.value) || 0;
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
                              aria-label="Remove item"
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

              <div className="text-[15px] font-bold text-[#20272B] tabular-nums">
                Order total: {formatRs(orderTotal)}
              </div>
            </form>
          )}
        </>
      ) : (
        <>
          <PageHeader
            title="Purchase orders"
            subtitle="Open and received supplier orders"
            actions={<Button onClick={() => setView("NEW")}>New order</Button>}
          />
          <TableCard>
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Deliver to</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-medium">{o.orderNumber}</td>
                    <td className="px-4 py-3">{o.supplier.name}</td>
                    <td className="px-4 py-3">{o.deliverySite.name}</td>
                    <td className="px-4 py-3">{formatDateDDMMYYYY(o.orderDate)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        tone={
                          o.status === "RECEIVED"
                            ? "success"
                            : o.status === "PART_DELIVERED"
                            ? "warning"
                            : "muted"
                        }
                      >
                        {o.status.replace("_", " ")}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatRs(o.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-right space-x-3">
                      {o.status !== "RECEIVED" && (
                        <Link
                          href={`/movement/receive?po=${o.orderNumber}`}
                          className="text-xs font-medium text-[#0D5045] hover:underline"
                        >
                          Receive
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPrintOrder(o);
                          setView("PRINT");
                        }}
                        className="text-xs font-medium text-[#20272B] hover:underline"
                      >
                        Print
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>
        </>
      )}
    </div>
  );
}
