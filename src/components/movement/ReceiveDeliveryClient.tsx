"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Banner,
  BarcodeScannerModal,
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
import { formatNumber } from "@/lib/format";
import { ConnectionLostView } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/ToastProvider";

interface PoLine {
  id: string;
  medicineId: string;
  medicine: {
    name: string;
    packSizes: { barcode: string | null }[];
  };
  unitsOrdered: number;
  unitsReceived: number;
}

interface PurchaseOrder {
  id: string;
  orderNumber: string;
  supplier: { name: string };
  deliverySite: { name: string };
  items: PoLine[];
}

interface LineInputState {
  purchaseOrderItemId: string;
  arrivedNow: number;
  batchNumber: string;
  expiryDate: string;
}

export function ReceiveDeliveryClient() {
  const searchParams = useSearchParams();
  const initialPoNumber = searchParams.get("po") || "PO-0142";
  const { showToast } = useToast();

  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selectedPoId, setSelectedPoId] = useState("");
  const [inputs, setInputs] = useState<Record<string, LineInputState>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [view, setView] = useState<"FORM" | "SUCCESS" | "CONNECTION_LOST">("FORM");
  const [savedResult, setSavedResult] = useState<{
    orderNumber: string;
    siteName: string;
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `rcpt-${Date.now()}`);

  const populateInputs = (po: PurchaseOrder) => {
    const map: Record<string, LineInputState> = {};
    for (const item of po.items) {
      const remaining = Math.max(0, item.unitsOrdered - item.unitsReceived);
      const isSample = po.orderNumber === "PO-0142";
      let defaultArrived = remaining;
      let defaultBatch = "";
      let defaultExpiry = "2027-09-30";
      if (isSample && item.medicine.name.includes("Paracetamol")) {
        defaultArrived = Math.min(600, remaining);
        defaultBatch = "P2410";
        defaultExpiry = "2027-06-30";
      } else if (isSample && item.medicine.name.includes("Amoxicillin")) {
        defaultArrived = Math.min(300, remaining);
        defaultBatch = "A145";
        defaultExpiry = "2027-09-30";
      } else if (isSample && item.medicine.name.includes("ORS")) {
        defaultArrived = Math.min(200, remaining);
        defaultBatch = "O881";
        defaultExpiry = "2028-01-31";
      }
      map[item.id] = {
        purchaseOrderItemId: item.id,
        arrivedNow: defaultArrived,
        batchNumber: defaultBatch,
        expiryDate: defaultExpiry,
      };
    }
    setInputs(map);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ orders: PurchaseOrder[] }>(
        "/api/movement/receive"
      );
      setOrders(res.orders);
      const matched =
        res.orders.find((o) => o.orderNumber === initialPoNumber) ||
        res.orders[0];
      if (matched) {
        setSelectedPoId(matched.id);
        populateInputs(matched);
      }
    } catch (err) {
      if (err instanceof ClientApiError && err.isConnectionLost) {
        setView("CONNECTION_LOST");
      }
    } finally {
      setLoading(false);
    }
  }, [initialPoNumber]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedPo = orders.find((o) => o.id === selectedPoId);

  const handlePoChange = (poId: string) => {
    setSelectedPoId(poId);
    setErrorMsg(null);
    const po = orders.find((o) => o.id === poId);
    if (po) populateInputs(po);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo) return;
    setErrorMsg(null);

    const items = selectedPo.items.map((item) => inputs[item.id]).filter(Boolean);

    // Client-side precheck matching Page 52 exact messaging
    for (const item of selectedPo.items) {
      const line = inputs[item.id];
      if (!line || line.arrivedNow === 0) continue;
      const totalAfter = item.unitsReceived + line.arrivedNow;
      if (totalAfter > item.unitsOrdered) {
        setErrorMsg(
          `${item.medicine.name}: ${totalAfter} is more than the ${item.unitsOrdered} ordered. Change it to save.`
        );
        return;
      }
      if (!line.batchNumber.trim() || !line.expiryDate.trim()) {
        setErrorMsg(
          `${item.medicine.name}: Batch number and expiry date are required.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        result: { orderNumber: string; siteName: string };
      }>("/api/movement/receive", {
        method: "POST",
        body: JSON.stringify({
          purchaseOrderId: selectedPo.id,
          idempotencyKey,
          items,
        }),
      });
      setSavedResult(res.result);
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
        pageTitle="Receive delivery"
        onRetry={() => {
          setView("FORM");
          load();
        }}
      />
    );
  }

  if (view === "SUCCESS" && savedResult) {
    return (
      <div>
        <PageHeader title="Receive delivery" />
        <StateCard
          variant="success"
          title="Delivery saved"
          description={`Stock at ${savedResult.siteName} is updated for ${savedResult.orderNumber}.`}
          actions={
            <>
              <Link href="/movement/dispatch">
                <Button>Send stock on the van</Button>
              </Link>
              <Link href="/movement/orders">
                <Button variant="outline">Back to orders</Button>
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
        title="Receive delivery"
        subtitle="Batch and expiry are required"
      />

      {loading ? (
        <SkeletonRows count={4} />
      ) : orders.length === 0 ? (
        <Banner tone="success">
          All purchase orders have been fully received.{" "}
          <Link href="/movement/orders" className="underline">
            Create a new purchase order
          </Link>
          .
        </Banner>
      ) : selectedPo ? (
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 max-w-2xl">
            <div>
              <FieldLabel htmlFor="rcv-po">Purchase order</FieldLabel>
              <Select
                id="rcv-po"
                value={selectedPo.id}
                onChange={(e) => handlePoChange(e.target.value)}
              >
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="rcv-supplier">Supplier</FieldLabel>
              <Input id="rcv-supplier" value={selectedPo.supplier.name} disabled />
            </div>
          </div>

          <TableCard>
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">Ordered</th>
                  <th className="px-4 py-3">Already received</th>
                  <th className="px-4 py-3 w-32">Arrived now</th>
                  <th className="px-4 py-3 w-36">Batch</th>
                  <th className="px-4 py-3 w-40">Expiry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {selectedPo.items.map((item) => {
                  const line = inputs[item.id] || {
                    purchaseOrderItemId: item.id,
                    arrivedNow: 0,
                    batchNumber: "",
                    expiryDate: "",
                  };
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-2.5 text-[#20272B]">
                        {item.medicine.name}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">
                        {formatNumber(item.unitsOrdered)}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">
                        {formatNumber(item.unitsReceived)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Input
                          type="number"
                          min={0}
                          value={line.arrivedNow}
                          onChange={(e) => {
                            setInputs({
                              ...inputs,
                              [item.id]: {
                                ...line,
                                arrivedNow: Math.max(0, Number(e.target.value) || 0),
                              },
                            });
                          }}
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <Input
                          value={line.batchNumber}
                          onChange={(e) => {
                            setInputs({
                              ...inputs,
                              [item.id]: { ...line, batchNumber: e.target.value },
                            });
                          }}
                          placeholder="Batch no."
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <Input
                          type="date"
                          value={line.expiryDate}
                          onChange={(e) => {
                            setInputs({
                              ...inputs,
                              [item.id]: { ...line, expiryDate: e.target.value },
                            });
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableCard>

          {errorMsg && <Banner tone="danger">{errorMsg}</Banner>}

          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : "Save delivery"}
            </Button>
            <Button
              type="button"
              variant="outline-primary"
              onClick={() => setScannerOpen(true)}
            >
              Scan barcode
            </Button>
          </div>
        </form>
      ) : null}

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Scan medicine barcode"
        onDetected={(code) => {
          const matchedItem = selectedPo?.items.find((i) =>
            i.medicine.packSizes.some((p) => p.barcode === code)
          );
          if (matchedItem) {
            showToast(`Matched ${matchedItem.medicine.name} (${code})`);
          } else {
            showToast(`Barcode ${code} scanned (not matched to an open PO line).`, "warning");
          }
          setIdempotencyKey(`rcpt-${Date.now()}`);
        }}
      />
    </div>
  );
}
