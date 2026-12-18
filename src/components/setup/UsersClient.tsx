"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RoleCode } from "@prisma/client";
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

interface UserRow {
  id: string;
  username: string;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  active: boolean;
  sites: string[];
}

interface RoleOption {
  id: string;
  code: RoleCode;
  name: string;
}

interface SiteOption {
  id: string;
  name: string;
}

export function UsersClient() {
  const { showToast } = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [sites, setSites] = useState<SiteOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"LIST" | "ADD" | "CREATED" | "CONFIRM_OFF">(
    "LIST"
  );
  const [targetOffUser, setTargetOffUser] = useState<UserRow | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Add form state
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [roleCode, setRoleCode] = useState<RoleCode>(RoleCode.STORE_STAFF);
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);
  const [temporaryPassword, setTemporaryPassword] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        users: UserRow[];
        roles: RoleOption[];
        sites: SiteOption[];
      }>("/api/setup/users");
      setUsers(res.users);
      setRoles(res.roles);
      setSites(res.sites);
      if (selectedSiteIds.length === 0 && res.sites.length > 0) {
        const cr = res.sites.find((s) => s.name === "College Road") || res.sites[0];
        setSelectedSiteIds([cr.id]);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedSiteIds.length]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/setup/users", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          username,
          roleCode,
          siteIds: roleCode === RoleCode.ADMINISTRATOR ? [] : selectedSiteIds,
          temporaryPassword,
        }),
      });
      setFullName("");
      setUsername("");
      setTemporaryPassword("");
      setView("CREATED");
      await load();
    } catch (err) {
      setErrorMsg(
        err instanceof ClientApiError ? err.message : "Could not create user."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (user: UserRow, nextActive: boolean) => {
    setSubmitting(true);
    try {
      await apiFetch(`/api/setup/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: nextActive }),
      });
      showToast(nextActive ? `${user.fullName} switched on.` : `${user.fullName} switched off.`);
      setTargetOffUser(null);
      setView("LIST");
      await load();
    } catch (err) {
      showToast(
        err instanceof ClientApiError ? err.message : "Could not update user.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (view === "CREATED") {
    return (
      <div>
        <PageHeader title="Users" />
        <StateCard
          variant="success"
          title="User created"
          description="They must change the temporary password at first sign-in."
          actions={<Button onClick={() => setView("LIST")}>Back to users</Button>}
        />
      </div>
    );
  }

  if (view === "CONFIRM_OFF" && targetOffUser) {
    return (
      <div>
        <PageHeader title="Users" />
        <StateCard
          variant="warning"
          title="Switch off this user?"
          description="They are signed out and cannot sign in again. Their history is kept."
          actions={
            <>
              <Button
                disabled={submitting}
                onClick={() => handleToggleActive(targetOffUser, false)}
              >
                {submitting ? "Switching off..." : "Switch off"}
              </Button>
              <Button
                variant="outline"
                disabled={submitting}
                onClick={() => {
                  setTargetOffUser(null);
                  setView("LIST");
                }}
              >
                Cancel
              </Button>
            </>
          }
        />
      </div>
    );
  }

  if (view === "ADD") {
    return (
      <div>
        <PageHeader
          title="Add user"
          subtitle="One role, one or more sites"
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setErrorMsg(null);
                  setView("LIST");
                }}
              >
                Cancel
              </Button>
              <Button type="submit" form="add-user-form" disabled={submitting}>
                {submitting ? "Creating..." : "Create user"}
              </Button>
            </>
          }
        />

        {errorMsg && (
          <Banner tone="danger" className="mb-4">
            {errorMsg}
          </Banner>
        )}

        <form id="add-user-form" onSubmit={handleCreateUser} className="space-y-5 max-w-4xl">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <FieldLabel htmlFor="u-fullname">Full name</FieldLabel>
              <Input
                id="u-fullname"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="u-username">Username</FieldLabel>
              <Input
                id="u-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel htmlFor="u-role">Role</FieldLabel>
              <Select
                id="u-role"
                value={roleCode}
                onChange={(e) => setRoleCode(e.target.value as RoleCode)}
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.code}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <FieldLabel>Sites</FieldLabel>
              {roleCode === RoleCode.ADMINISTRATOR ? (
                <Input value="All sites" disabled />
              ) : (
                <div className="rounded-[6px] border border-[#B8C2C5] bg-white p-3 space-y-1.5 max-h-48 overflow-y-auto">
                  {sites.map((s) => (
                    <label
                      key={s.id}
                      className="flex items-center gap-2 text-sm text-[#20272B] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedSiteIds.includes(s.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedSiteIds([...selectedSiteIds, s.id]);
                          } else {
                            setSelectedSiteIds(
                              selectedSiteIds.filter((id) => id !== s.id)
                            );
                          }
                        }}
                      />
                      <span>{s.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div>
              <FieldLabel htmlFor="u-temp-pass">Temporary password</FieldLabel>
              <Input
                id="u-temp-pass"
                type="password"
                value={temporaryPassword}
                onChange={(e) => setTemporaryPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                required
              />
            </div>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Users"
        subtitle="One login per person"
        actions={<Button onClick={() => setView("ADD")}>Add user</Button>}
      />

      {loading ? (
        <SkeletonRows count={4} />
      ) : (
        <TableCard>
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-[#D8DEDF] bg-[#F0F2F4] text-[12px] font-medium text-[#68747A]">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Sites</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EAEB]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 text-[#20272B]">{u.fullName}</td>
                  <td className="px-4 py-3 text-[#20272B]">{u.roleName}</td>
                  <td className="px-4 py-3 text-[#20272B]">
                    {u.sites.join(", ")}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={u.active ? "success" : "muted"}>
                      {u.active ? "Active" : "Off"}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3">
                    {u.active ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setTargetOffUser(u);
                          setView("CONFIRM_OFF");
                        }}
                      >
                        Switch off
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleToggleActive(u, true)}
                      >
                        Switch on
                      </Button>
                    )}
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
