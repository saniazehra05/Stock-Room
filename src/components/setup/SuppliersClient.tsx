"use client";

import React, { useCallback, useEffect, useState } from "react";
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
import { useToast } from "@/components/ui/ToastProvider";

interface SupplierRow {
  id: string;
  name: string;
  address: string;
  returnWindowDays: number;
}

export function SuppliersClient() {
  const { showToast } = useToast();
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<SupplierRow | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [returnWindowDays, setReturnWindowDays] = useState(60);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ suppliers: SupplierRow[] }>(
        "/api/setup/suppliers"
      );
      setSuppliers(res.suppliers);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch("/api/setup/suppliers", {
        method: "POST",
        body: JSON.stringify({ name, address, returnWindowDays }),
      });
      showToast(`Supplier ${name} added.`);
      setShowAdd(false);
      setName("");
      setAddress("");
      setReturnWindowDays(60);
      await load();
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not add supplier."
      );
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setErrorMsg(null);
    try {
      await apiFetch("/api/setup/suppliers", {
        method: "PATCH",
        body: JSON.stringify(editing),
      });
      showToast(`Updated ${editing.name}.`);
      setEditing(null);
      await load();
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not update supplier."
      );
    }
  };

  return (
    <div>
      <PageHeader
        title="Suppliers"
        subtitle="Return window is 60 days unless changed"
        actions={
          <Button
            onClick={() => {
              setErrorMsg(null);
              setShowAdd((v) => !v);
            }}
          >
            Add supplier
          </Button>
        }
      />

      {errorMsg && (
        <Banner tone="danger" className="mb-4">
          {errorMsg}
        </Banner>
      )}

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="mb-6 rounded-[8px] border border-[#D8DEDF] bg-[#F5F7F7] p-4 space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <FieldLabel htmlFor="supp-name">Supplier name</FieldLabel>
              <Input
                id="supp-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="supp-addr">Address</FieldLabel>
              <Input
                id="supp-addr"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="supp-win">Return window (days)</FieldLabel>
              <Input
                id="supp-win"
                type="number"
                min={1}
                max={365}
                value={returnWindowDays}
                onChange={(e) => setReturnWindowDays(Number(e.target.value) || 60)}
                required
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button type="submit">Save supplier</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAdd(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {editing && (
        <form
          onSubmit={handleUpdate}
          className="mb-6 rounded-[8px] border border-[#D8DEDF] bg-[#F5F7F7] p-4 space-y-4"
        >
          <div className="font-semibold text-sm">Edit {editing.name}</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <FieldLabel>Supplier name</FieldLabel>
              <Input
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                required
              />
            </div>
            <div>
              <FieldLabel>Address</FieldLabel>
              <Input
                value={editing.address}
                onChange={(e) =>
                  setEditing({ ...editing, address: e.target.value })
                }
                required
              />
            </div>
            <div>
              <FieldLabel>Return window (days)</FieldLabel>
              <Input
                type="number"
                min={1}
                max={365}
                value={editing.returnWindowDays}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    returnWindowDays: Number(e.target.value) || 60,
                  })
                }
                required
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button type="submit">Update supplier</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <SkeletonRows count={3} />
      ) : (
        <TableCard>
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3">Return window</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAEB]">
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 text-[#20272B]">{s.name}</td>
                  <td className="px-4 py-3 text-[#20272B]">{s.address}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {s.returnWindowDays} days
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setEditing(s)}
                      className="text-xs font-medium text-[#0D5045] hover:underline"
                    >
                      Edit
                    </button>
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
