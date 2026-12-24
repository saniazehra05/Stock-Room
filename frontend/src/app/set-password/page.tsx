"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Banner, Button, FieldLabel, Input } from "@/components/ui/primitives";
import { apiFetch, ClientApiError } from "@/lib/client-api";

export default function SetPasswordPage() {
  const router = useRouter();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const res = await apiFetch<{ redirectTo: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ newPassword, confirmPassword }),
      });
      router.push(res.redirectTo);
      router.refresh();
    } catch (err) {
      if (err instanceof ClientApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Could not save password.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0F352E] px-4 py-10">
      <div className="w-full max-w-[400px] rounded-[8px] bg-white p-8 shadow-sm">
        <h1 className="font-heading text-[24px] font-bold tracking-tight text-[#20272B]">
          Set a new password
        </h1>
        <p className="mt-1 text-[13px] text-[#68747A]">
          Needed the first time you sign in.
        </p>

        {errorMessage && (
          <Banner tone="accent-danger" className="mt-5">
            {errorMessage}
          </Banner>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <FieldLabel htmlFor="newPassword">New password</FieldLabel>
            <Input
              id="newPassword"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div>
            <FieldLabel htmlFor="confirmPassword">Type it again</FieldLabel>
            <Input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <Button type="submit" disabled={submitting} className="mt-1 w-full h-10">
            {submitting ? "Saving..." : "Save password"}
          </Button>
        </form>

        <p className="mt-4 text-[12.5px] text-[#68747A]">
          Do not use your name or phone number.
        </p>
      </div>
    </div>
  );
}
