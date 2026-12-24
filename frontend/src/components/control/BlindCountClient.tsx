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
import { formatDateShort } from "@/lib/format";
import { useToast } from "@/components/ui/ToastProvider";

interface RackOption {
  id: string;
  code: string;
  name: string;
}

interface BlindCountLine {
  medicineId: string;
  medicineName: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  countedQty: number | null;
}

export function BlindCountClient({ siteId }: { siteId: string }) {
  const { showToast } = useToast();
  const [racks, setRacks] = useState<RackOption[]>([]);
  const [selectedRackId, setSelectedRackId] = useState("");
  const [rackCode, setRackCode] = useState("R2");
  const [items, setItems] = useState<BlindCountLine[]>([]);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [view, setView] = useState<"FORM" | "SENT">("FORM");

  const load = useCallback(
    async (rackId?: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch<{
          racks: RackOption[];
          rack: RackOption | null;
          items: BlindCountLine[];
        }>(
          `/api/control/count?siteId=${siteId}${rackId ? `&rackId=${rackId}` : ""}`
        );
        setRacks(res.racks);
        if (res.rack) {
          setSelectedRackId(res.rack.id);
          setRackCode(res.rack.code);
        }
        setItems(res.items);
        const initial: Record<string, string> = {};
        res.items.forEach((it) => {
          initial[it.batchId] =
            it.countedQty !== null && it.countedQty !== undefined
              ? String(it.countedQty)
              : "";
        });
        setCounts(initial);
      } finally {
        setLoading(false);
      }
    },
    [siteId]
  );

  useEffect(() => {
    load();
  }, [load]);

  const submitCount = async (mode: "DRAFT" | "SUBMIT") => {
    setErrorMsg(null);
    if (!selectedRackId || items.length === 0) return;

    const payloadItems = items.map((it) => {
      const raw = counts[it.batchId]?.trim() ?? "";
      return {
        medicineId: it.medicineId,
        batchId: it.batchId,
        countedQty: raw === "" ? null : Math.max(0, Number(raw)),
      };
    });

    if (mode === "SUBMIT" && payloadItems.some((i) => i.countedQty === null)) {
      setErrorMsg("Enter counted quantities for all medicines before sending for approval.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/api/control/count", {
        method: "POST",
        body: JSON.stringify({
          siteId,
          rackId: selectedRackId,
          mode,
          items: payloadItems,
        }),
      });
      if (mode === "DRAFT") {
        showToast("Draft count saved for later.");
      } else {
        setView("SENT");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not save count."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "SENT") {
    return (
      <div>
        <PageHeader title="Count" />
        <StateCard
          variant="success"
          title="Count sent for approval"
          description="Stock does not change until it is approved."
          actions={
            <Button
              onClick={() => {
                setView("FORM");
                load(selectedRackId);
              }}
            >
              Count another rack
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={`Count rack ${rackCode}`}
        subtitle="Blind count"
        actions={
          racks.length > 1 && (
            <div className="w-40">
              <Select
                aria-label="Select rack"
                value={selectedRackId}
                onChange={(e) => {
                  setSelectedRackId(e.target.value);
                  load(e.target.value);
                }}
              >
                {racks.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>
          )
        }
      />

      <p className="mb-4 text-[13px] text-[#68747A]">
        Count what is on the shelf. The computer figure is hidden on purpose. Sales can continue.
      </p>

      {errorMsg && (
        <Banner tone="danger" className="mb-4">
          {errorMsg}
        </Banner>
      )}

      {loading ? (
        <SkeletonRows count={3} />
      ) : items.length === 0 ? (
        <Banner tone="warning">No stock batches assigned to Rack {rackCode}.</Banner>
      ) : (
        <div className="space-y-5">
          <TableCard>
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3 w-40">You counted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {items.map((item) => (
                  <tr key={item.batchId}>
                    <td className="px-4 py-3 text-[#20272B]">
                      {item.medicineName}
                    </td>
                    <td className="px-4 py-3 text-[#20272B]">
                      {item.batchNumber}
                    </td>
                    <td className="px-4 py-3 text-[#20272B]">
                      {formatDateShort(item.expiryDate)}
                    </td>
                    <td className="px-4 py-2.5">
                      <FieldLabel
                        htmlFor={`count-${item.batchId}`}
                        className="sr-only"
                      >
                        Count for {item.medicineName}
                      </FieldLabel>
                      <Input
                        id={`count-${item.batchId}`}
                        type="number"
                        min={0}
                        value={counts[item.batchId] ?? ""}
                        onChange={(e) =>
                          setCounts({
                            ...counts,
                            [item.batchId]: e.target.value,
                          })
                        }
                        className="border-2 border-[#20272B]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              disabled={submitting}
              onClick={() => submitCount("SUBMIT")}
            >
              Send for approval
            </Button>
            <Button
              type="button"
              variant="outline-primary"
              disabled={submitting}
              onClick={() => submitCount("DRAFT")}
            >
              Save for later
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
