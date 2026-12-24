"use client";

import React, { useCallback, useEffect, useState } from "react";
import { SiteType } from "@prisma/client";
import {
  Banner,
  Button,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  SkeletonRows,
  StatusBadge,
  TableCard,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";
import { useToast } from "@/components/ui/ToastProvider";

interface SiteRow {
  id: string;
  name: string;
  code: string;
  type: SiteType;
  is24Hours: boolean;
  active: boolean;
  address: string | null;
  rackCount: number;
  racks: { id: string; code: string; name: string }[];
  movementsCount: number;
}

export function SitesClient() {
  const { showToast } = useToast();
  const [sites, setSites] = useState<SiteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"NONE" | "ADD_SITE" | "ADD_RACK" | "EDIT_SITE">(
    "NONE"
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form states
  const [siteName, setSiteName] = useState("");
  const [siteCode, setSiteCode] = useState("");
  const [siteType, setSiteType] = useState<SiteType>("STORE");
  const [is24Hours, setIs24Hours] = useState(false);
  const [initialRacks, setInitialRacks] = useState(4);

  const [rackSiteId, setRackSiteId] = useState("");
  const [rackCode, setRackCode] = useState("");
  const [rackName, setRackName] = useState("");

  const [editingSite, setEditingSite] = useState<SiteRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ sites: SiteRow[] }>("/api/setup/sites");
      setSites(res.sites);
      if (!rackSiteId && res.sites[0]) setRackSiteId(res.sites[0].id);
    } finally {
      setLoading(false);
    }
  }, [rackSiteId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch("/api/setup/sites", {
        method: "POST",
        body: JSON.stringify({
          action: "ADD_SITE",
          name: siteName,
          code: siteCode,
          type: siteType,
          is24Hours,
          initialRacks,
        }),
      });
      showToast(`Site ${siteName} created.`);
      setMode("NONE");
      setSiteName("");
      setSiteCode("");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof ClientApiError ? err.message : "Could not add site.");
    }
  };

  const handleAddRack = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiFetch("/api/setup/sites", {
        method: "POST",
        body: JSON.stringify({
          action: "ADD_RACK",
          siteId: rackSiteId,
          code: rackCode,
          name: rackName || `Rack ${rackCode}`,
        }),
      });
      showToast(`Rack ${rackCode} added.`);
      setMode("NONE");
      setRackCode("");
      setRackName("");
      await load();
    } catch (err) {
      setErrorMsg(err instanceof ClientApiError ? err.message : "Could not add rack.");
    }
  };

  const handleUpdateSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSite) return;
    setErrorMsg(null);
    try {
      await apiFetch("/api/setup/sites", {
        method: "PATCH",
        body: JSON.stringify({
          id: editingSite.id,
          name: editingSite.name,
          type: editingSite.type,
          is24Hours: editingSite.is24Hours,
          active: editingSite.active,
        }),
      });
      showToast(`Updated ${editingSite.name}.`);
      setMode("NONE");
      setEditingSite(null);
      await load();
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not update site."
      );
    }
  };

  return (
    <div>
      <PageHeader
        title="Sites and racks"
        subtitle={`${sites.length} sites. Nothing is deleted, only made inactive.`}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setErrorMsg(null);
                setMode("ADD_RACK");
              }}
            >
              Add rack
            </Button>
            <Button
              onClick={() => {
                setErrorMsg(null);
                setMode("ADD_SITE");
              }}
            >
              Add site
            </Button>
          </>
        }
      />

      {errorMsg && (
        <Banner tone="danger" className="mb-4">
          {errorMsg}
        </Banner>
      )}

      {mode === "ADD_SITE" && (
        <form
          onSubmit={handleAddSite}
          className="mb-6 rounded-[8px] border border-[#D8DEDF] bg-[#F5F7F7] p-4 space-y-4"
        >
          <div className="font-semibold text-sm">New site</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <FieldLabel htmlFor="site-name">Site name</FieldLabel>
              <Input
                id="site-name"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="site-code">Code</FieldLabel>
              <Input
                id="site-code"
                value={siteCode}
                onChange={(e) => setSiteCode(e.target.value)}
                placeholder="ST-07"
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="site-type">Type</FieldLabel>
              <Select
                id="site-type"
                value={siteType}
                onChange={(e) => setSiteType(e.target.value as SiteType)}
              >
                <option value="STORE">Store</option>
                <option value="WAREHOUSE">Warehouse</option>
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="site-racks">Initial racks</FieldLabel>
              <Input
                id="site-racks"
                type="number"
                min={1}
                max={30}
                value={initialRacks}
                onChange={(e) => setInitialRacks(Number(e.target.value) || 4)}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={is24Hours}
              onChange={(e) => setIs24Hours(e.target.checked)}
            />
            24 hours operation
          </label>
          <div className="flex gap-2">
            <Button type="submit">Save site</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setMode("NONE")}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {mode === "ADD_RACK" && (
        <form
          onSubmit={handleAddRack}
          className="mb-6 rounded-[8px] border border-[#D8DEDF] bg-[#F5F7F7] p-4 space-y-4"
        >
          <div className="font-semibold text-sm">Add rack to site</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <FieldLabel htmlFor="rack-site">Site</FieldLabel>
              <Select
                id="rack-site"
                value={rackSiteId}
                onChange={(e) => setRackSiteId(e.target.value)}
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="rack-code">Rack code</FieldLabel>
              <Input
                id="rack-code"
                value={rackCode}
                onChange={(e) => setRackCode(e.target.value)}
                placeholder="R7"
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="rack-name">Rack name</FieldLabel>
              <Input
                id="rack-name"
                value={rackName}
                onChange={(e) => setRackName(e.target.value)}
                placeholder="Rack R7"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button type="submit">Add rack</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setMode("NONE")}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {mode === "EDIT_SITE" && editingSite && (
        <form
          onSubmit={handleUpdateSite}
          className="mb-6 rounded-[8px] border border-[#D8DEDF] bg-[#F5F7F7] p-4 space-y-4"
        >
          <div className="font-semibold text-sm">Edit {editingSite.name}</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <FieldLabel>Site name</FieldLabel>
              <Input
                value={editingSite.name}
                onChange={(e) =>
                  setEditingSite({ ...editingSite, name: e.target.value })
                }
                required
              />
            </div>
            <div>
              <FieldLabel>Type</FieldLabel>
              <Select
                value={editingSite.type}
                onChange={(e) =>
                  setEditingSite({
                    ...editingSite,
                    type: e.target.value as SiteType,
                  })
                }
              >
                <option value="STORE">Store</option>
                <option value="WAREHOUSE">Warehouse</option>
              </Select>
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={editingSite.is24Hours}
                  onChange={(e) =>
                    setEditingSite({
                      ...editingSite,
                      is24Hours: e.target.checked,
                    })
                  }
                />
                24 hours
              </label>
            </div>
          </div>
          <div className="flex gap-2">
            <Button type="submit">Save changes</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingSite(null);
                setMode("NONE");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <SkeletonRows count={5} />
      ) : (
        <TableCard>
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                <th className="px-4 py-3">Site</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Racks</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAEB]">
              {sites.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 text-[#20272B]">{s.name}</td>
                  <td className="px-4 py-3 text-[#20272B]">
                    {s.type === "WAREHOUSE"
                      ? "Warehouse"
                      : s.is24Hours
                      ? "Store, 24 hours"
                      : "Store"}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{s.rackCount}</td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={s.active ? "success" : "muted"}>
                      {s.active ? "Active" : "Inactive"}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right space-x-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSite(s);
                        setMode("EDIT_SITE");
                      }}
                      className="text-xs font-medium text-[#0D5045] hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch("/api/setup/sites", {
                          method: "PATCH",
                          body: JSON.stringify({ id: s.id, active: !s.active }),
                        });
                        showToast(
                          `${s.name} marked ${!s.active ? "active" : "inactive"}.`
                        );
                        await load();
                      }}
                      className="text-xs font-medium text-[#68747A] hover:underline"
                    >
                      {s.active ? "Deactivate" : "Activate"}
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
