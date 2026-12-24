"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Banner,
  Button,
  FieldLabel,
  Input,
  Select,
} from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";

export function SignupClient({
  stores,
}: {
  stores: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [organizationCode, setOrganizationCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [siteOptions, setSiteOptions] = useState(stores);
  const [siteId, setSiteId] = useState(stores[0]?.id ?? "");
  const [loadingSites, setLoadingSites] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const code = organizationCode.trim();
    setSiteOptions([]);
    setSiteId("");
    if (!code) {
      setLoadingSites(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingSites(true);
      try {
        const result = await apiFetch<{ sites: { id: string; name: string }[] }>(
          `/api/auth/organization-sites?code=${encodeURIComponent(code)}`
        );
        if (active) setSiteOptions(result.sites);
      } catch (error) {
        if (active && error instanceof ClientApiError) setErrorMessage(error.message);
      } finally {
        if (active) setLoadingSites(false);
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [organizationCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const res = await apiFetch<{ redirectTo: string }>("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({
          organizationCode,
          fullName,
          username,
          siteId,
          password,
          confirmPassword,
        }),
      });
      router.push(res.redirectTo);
      router.refresh();
    } catch (err) {
      if (err instanceof ClientApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Could not create account.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0F352E] px-4 py-10">
      <div className="w-full max-w-[420px] rounded-[8px] bg-white p-8 shadow-sm">
        <div className="mb-5 grid grid-cols-2 rounded-[6px] border border-[#D8DEDF] bg-[#F5F7F7] p-1 text-[13px] font-medium">
          <Link
            href="/login"
            className="rounded-[4px] py-1.5 text-center text-[#68747A] hover:text-[#20272B]"
          >
            Sign in
          </Link>
          <span className="rounded-[4px] bg-white py-1.5 text-center font-semibold text-[#0D5045] shadow-2xs">
            Sign up
          </span>
        </div>

        <h1 className="font-heading text-[24px] font-bold tracking-tight text-[#20272B]">
          Create StockRoom account
        </h1>
        <p className="mt-1 text-[13px] text-[#68747A]">
          New accounts start as Store Staff. Ask your administrator for role changes.
        </p>

        {errorMessage && (
          <Banner tone="accent-danger" className="mt-5">
            {errorMessage}
          </Banner>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <FieldLabel htmlFor="signup-company-code">Company code</FieldLabel>
            <Input
              id="signup-company-code"
              value={organizationCode}
              onChange={(e) => {
                setErrorMessage(null);
                setOrganizationCode(e.target.value);
              }}
              required
              autoComplete="organization"
              autoFocus
            />
          </div>

          <div>
            <FieldLabel htmlFor="signup-fullname">Full name</FieldLabel>
            <Input
              id="signup-fullname"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div>
            <FieldLabel htmlFor="signup-username">Username</FieldLabel>
            <Input
              id="signup-username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          <div>
            <FieldLabel htmlFor="signup-site">Store branch</FieldLabel>
            <Select
              id="signup-site"
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              required
              disabled={loadingSites || siteOptions.length === 0}
            >
              {loadingSites && <option value="">Loading branches...</option>}
              {!loadingSites && siteOptions.length === 0 && (
                <option value="">Enter a valid company code first</option>
              )}
              {siteOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <FieldLabel htmlFor="signup-password">Password</FieldLabel>
            <Input
              id="signup-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <div>
            <FieldLabel htmlFor="signup-confirm">Type password again</FieldLabel>
            <Input
              id="signup-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <Button type="submit" disabled={submitting} className="mt-1 w-full h-10">
            {submitting ? "Creating account..." : "Create account"}
          </Button>
        </form>

        <p className="mt-4 text-[12.5px] text-[#68747A]">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-[#0D5045] hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
