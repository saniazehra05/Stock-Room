"use client";

import React, { useCallback, useEffect, useState } from "react";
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
  StatusBadge,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { useToast } from "@/components/ui/ToastProvider";

interface PackSize {
  id?: string;
  packName: string;
  unitsInPack: number;
  barcode: string | null;
  defaultCostPerPack?: number;
}

interface MedicineItem {
  id: string;
  name: string;
  genericName: string | null;
  manufacturer: string | null;
  form: string;
  strength: string;
  hsnCode: string | null;
  schedule: "NONE" | "H";
  active: boolean;
  packSizes: PackSize[];
}

const SAMPLE_LOADING_REPORT_ROWS = [
  {
    row: 1,
    medicine: "Atorvastatin 20 mg, strip of 30",
    proposedCorrection: "Schedule h → H. Expiry 30 Sep 2028.",
    checkWithClient: "Cost is blank. Store 6 has 0.5.",
  },
  {
    row: 2,
    medicine: "Salbutamol 2 mg, 15 tablets",
    proposedCorrection: "SCH-H → H. Dec-2026 → 31 Dec 2026.",
    checkWithClient: "Generic name is blank. Expires in 15 days.",
  },
  {
    row: 3,
    medicine: "Ciprofloxacin 500 mg, 10 tablets",
    proposedCorrection: "SCH-H → H. Jan-2028 → 31 Jan 2028.",
    checkWithClient: "Confirm supplier spelling.",
  },
  {
    row: 4,
    medicine: "Ambroxol syrup 100 ml",
    proposedCorrection: "06/27 → 30 Jun 2027.",
    checkWithClient: "Is it really not Schedule H?",
  },
  {
    row: 5,
    medicine: "Enalapril 5 mg, strip of 30",
    proposedCorrection: "Schedule h → H. Expiry 31 Aug 2028. Supplier spelling matched to row 3.",
    checkWithClient: "Store 1 has 0.25.",
  },
  {
    row: 6,
    medicine: "Iron sucrose injection 5 ml",
    proposedCorrection: "Dec-2026 → 31 Dec 2026.",
    checkWithClient: "Expires in 15 days.",
  },
];

export function ItemsClient() {
  const { showToast } = useToast();
  const [items, setItems] = useState<MedicineItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"LIST" | "FORM" | "SAVED" | "REPORT">("LIST");
  const [savedItemName, setSavedItemName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Form fields
  const [name, setName] = useState("");
  const [genericName, setGenericName] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [form, setForm] = useState("Tablet");
  const [strength, setStrength] = useState("");
  const [hsnCode, setHsnCode] = useState("");
  const [schedule, setSchedule] = useState<"NONE" | "H">("NONE");
  const [packSizes, setPackSizes] = useState<PackSize[]>([
    { packName: "Strip", unitsInPack: 10, barcode: "" },
  ]);

  const load = useCallback(async (q: string = "") => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: MedicineItem[] }>(
        `/api/items?q=${encodeURIComponent(q)}`
      );
      setItems(res.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(search);
  }, [load, search]);

  const openNew = () => {
    setEditingId(null);
    setName("");
    setGenericName("");
    setManufacturer("");
    setForm("Tablet");
    setStrength("");
    setHsnCode("");
    setSchedule("NONE");
    setPackSizes([{ packName: "Strip of 10", unitsInPack: 10, barcode: "" }]);
    setErrorMsg(null);
    setView("FORM");
  };

  const openEdit = (item: MedicineItem) => {
    setEditingId(item.id);
    setName(item.name);
    setGenericName(item.genericName || "");
    setManufacturer(item.manufacturer || "");
    setForm(item.form);
    setStrength(item.strength);
    setHsnCode(item.hsnCode || "");
    setSchedule(item.schedule);
    setPackSizes(
      item.packSizes.length > 0
        ? item.packSizes.map((p) => ({ ...p, barcode: p.barcode || "" }))
        : [{ packName: "Strip", unitsInPack: 10, barcode: "" }]
    );
    setErrorMsg(null);
    setView("FORM");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const payload = {
        name,
        genericName: genericName || null,
        manufacturer: manufacturer || null,
        form,
        strength,
        hsnCode: hsnCode || null,
        schedule,
        packSizes: packSizes.map((p) => ({
          packName: p.packName,
          unitsInPack: Number(p.unitsInPack),
          barcode: p.barcode?.trim() || null,
        })),
      };

      if (editingId) {
        await apiFetch(`/api/items/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/api/items", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }

      setSavedItemName(name);
      setView("SAVED");
      await load(search);
    } catch (err) {
      setErrorMsg(err instanceof ClientApiError ? err.message : "Could not save item.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDiscontinue = async () => {
    if (!editingId) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/items/${editingId}`, {
        method: "PATCH",
        body: JSON.stringify({ active: false }),
      });
      showToast("Item marked discontinued.");
      setSavedItemName(name);
      setView("SAVED");
      await load(search);
    } catch (err) {
      setErrorMsg(err instanceof ClientApiError ? err.message : "Could not discontinue item.");
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "SAVED") {
    return (
      <div>
        <PageHeader title="Items" />
        <StateCard
          variant="success"
          title="Item saved"
          description={`${savedItemName} is updated.`}
          actions={<Button onClick={() => setView("LIST")}>Back to items</Button>}
        />
      </div>
    );
  }

  if (view === "REPORT") {
    return (
      <div>
        <PageHeader
          title="Loading report"
          subtitle="6 sample rows"
          actions={
            <>
              <Button variant="outline" onClick={() => window.print()}>
                Print report
              </Button>
              <Button variant="outline" onClick={() => setView("LIST")}>
                Back to items
              </Button>
            </>
          }
        />
        <p className="mb-4 text-[13px] text-[#68747A]">
          Proposed handling, to be agreed with the client. No batch number column was in these rows.
        </p>
        <TableCard className="print-sheet">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                <th className="px-4 py-3 w-14">Row</th>
                <th className="px-4 py-3">Medicine</th>
                <th className="px-4 py-3">Proposed correction</th>
                <th className="px-4 py-3">Check with client</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAEB]">
              {SAMPLE_LOADING_REPORT_ROWS.map((r) => (
                <tr key={r.row}>
                  <td className="px-4 py-3 tabular-nums">{r.row}</td>
                  <td className="px-4 py-3 font-medium text-[#20272B]">{r.medicine}</td>
                  <td className="px-4 py-3 text-[#20272B]">{r.proposedCorrection}</td>
                  <td className="px-4 py-3 text-[#20272B]">{r.checkWithClient}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      </div>
    );
  }

  if (view === "FORM") {
    return (
      <div>
        <PageHeader
          title={editingId ? "Edit item" : "Add item"}
          subtitle="Item details and pack sizes"
          actions={
            <>
              {editingId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleDiscontinue}
                  disabled={submitting}
                >
                  Mark discontinued
                </Button>
              )}
              <Button variant="outline" onClick={() => setView("LIST")}>
                Cancel
              </Button>
              <Button type="submit" form="item-form" disabled={submitting}>
                {submitting ? "Saving..." : "Save item"}
              </Button>
            </>
          }
        />

        {errorMsg && (
          <Banner tone="danger" className="mb-4">
            {errorMsg}
          </Banner>
        )}

        <form id="item-form" onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <FieldLabel htmlFor="item-name">Name</FieldLabel>
              <Input
                id="item-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="item-generic">Generic name</FieldLabel>
              <Input
                id="item-generic"
                value={genericName}
                onChange={(e) => setGenericName(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="item-mfg">Manufacturer</FieldLabel>
              <Input
                id="item-mfg"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
            <div>
              <FieldLabel htmlFor="item-form-field">Form</FieldLabel>
              <Input
                id="item-form-field"
                value={form}
                onChange={(e) => setForm(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="item-strength">Strength</FieldLabel>
              <Input
                id="item-strength"
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="item-hsn">HSN code</FieldLabel>
              <Input
                id="item-hsn"
                value={hsnCode}
                onChange={(e) => setHsnCode(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="item-schedule">Schedule (pharmacist sets)</FieldLabel>
              <Select
                id="item-schedule"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value as "NONE" | "H")}
              >
                <option value="NONE">None</option>
                <option value="H">H</option>
              </Select>
            </div>
          </div>

          <TableCard>
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                  <th className="px-4 py-3">Pack</th>
                  <th className="px-4 py-3">Units in pack</th>
                  <th className="px-4 py-3">Barcode</th>
                  <th className="px-4 py-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EAEB]">
                {packSizes.map((pack, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-2.5">
                      <Input
                        value={pack.packName}
                        onChange={(e) => {
                          const next = [...packSizes];
                          next[idx].packName = e.target.value;
                          setPackSizes(next);
                        }}
                        required
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <Input
                        type="number"
                        min={1}
                        value={pack.unitsInPack}
                        onChange={(e) => {
                          const next = [...packSizes];
                          next[idx].unitsInPack = Number(e.target.value) || 1;
                          setPackSizes(next);
                        }}
                        required
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <Input
                        value={pack.barcode || ""}
                        onChange={(e) => {
                          const next = [...packSizes];
                          next[idx].barcode = e.target.value;
                          setPackSizes(next);
                        }}
                        placeholder="Optional EAN/barcode"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {packSizes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPackSizes(packSizes.filter((_, i) => i !== idx))
                          }
                          className="text-[#68747A] hover:text-[#B33D3D]"
                          aria-label="Remove pack size"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableCard>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setPackSizes([
                ...packSizes,
                { packName: "", unitsInPack: 1, barcode: "" },
              ])
            }
          >
            <Plus className="h-3.5 w-3.5" />
            Add pack size
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Items"
        subtitle="One item, with its pack sizes"
        actions={
          <>
            <Button variant="outline" onClick={() => setView("REPORT")}>
              Loading report
            </Button>
            <Button onClick={openNew}>Add item</Button>
          </>
        }
      />

      <div className="mb-5 max-w-md">
        <FieldLabel htmlFor="items-search">Search name, generic or barcode</FieldLabel>
        <Input
          id="items-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search items..."
        />
      </div>

      {loading ? (
        <SkeletonRows count={5} />
      ) : (
        <TableCard>
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Generic name</th>
                <th className="px-4 py-3">Packs</th>
                <th className="px-4 py-3">Schedule</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAEB]">
              {items.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => openEdit(item)}
                  className="cursor-pointer hover:bg-[#FAFBFB]"
                >
                  <td className="px-4 py-3 font-medium text-[#20272B]">
                    {item.name}
                  </td>
                  <td className="px-4 py-3">
                    {item.genericName ? (
                      item.genericName
                    ) : (
                      <StatusBadge tone="danger">Missing</StatusBadge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#20272B]">
                    {item.packSizes.map((p) => p.packName).join(", ")}
                  </td>
                  <td className="px-4 py-3">
                    {item.schedule === "H" ? (
                      <StatusBadge tone="warning">H</StatusBadge>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={item.active ? "success" : "muted"}>
                      {item.active ? "Active" : "Discontinued"}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
    </div>
  );
}
