"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Banner, Button, FieldLabel, Input } from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reason = searchParams.get("reason");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [organizationCode, setOrganizationCode] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    reason === "signed_out" ? "You were signed out. Please sign in again." : null
  );
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const data = await apiFetch<{ redirectTo: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ organizationCode, username, password }),
      });
      router.push(data.redirectTo);
      router.refresh();
    } catch (err) {
      if (err instanceof ClientApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Wrong username or password.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0F352E] px-4 py-10">
      <div className="w-full max-w-[400px] rounded-[8px] bg-white p-8 shadow-sm">
        <div className="mb-5 grid grid-cols-2 rounded-[6px] border border-[#D8DEDF] bg-[#F5F7F7] p-1 text-[13px] font-medium">
          <span className="rounded-[4px] bg-white py-1.5 text-center font-semibold text-[#0D5045] shadow-2xs">
            Sign in
          </span>
          <Link
            href="/signup"
            className="rounded-[4px] py-1.5 text-center text-[#68747A] hover:text-[#20272B]"
          >
            Sign up
          </Link>
        </div>

        <h1 className="font-heading text-[24px] font-bold tracking-tight text-[#20272B]">
          Sign in to StockRoom
        </h1>
        <p className="mt-1 text-[13px] text-[#68747A]">
          Use your own login. Do not share it.
        </p>

        {errorMessage && (
          <Banner tone="accent-danger" className="mt-5">
            {errorMessage}
          </Banner>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <FieldLabel htmlFor="organizationCode">Company code</FieldLabel>
            <Input
              id="organizationCode"
              name="organizationCode"
              autoComplete="organization"
              value={organizationCode}
              onChange={(e) => setOrganizationCode(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div>
            <FieldLabel htmlFor="username">Username</FieldLabel>
            <Input
              id="username"
              name="username"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          <div>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="mt-1 w-full h-10"
          >
            {submitting ? "Signing in..." : "Sign in"}
          </Button>
        </form>

        <p className="mt-4 text-[12.5px] text-[#68747A]">
          Forgot password? Ask your administrator.
        </p>
        <p className="mt-1.5 text-[12.5px] text-[#68747A]">
          New staff member?{" "}
          <Link href="/signup" className="font-medium text-[#0D5045] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0F352E]" />
      }
    >
      <LoginForm />
    </Suspense>
  );
}
