"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { withRetryAfter } from "@/lib/client/retryAfter";

const INPUT =
  "w-full rounded-lg border border-ams-border bg-ams-field px-4 py-3 text-ams-heading focus:border-ams-accent focus:outline-none focus:ring-2 focus:ring-ams-accent/30";

/** Finalist sign-in (slip credential, field `login_id`) or organizer sign-in (field `user`). */
export default function FinalsSignIn({
  endpoint,
  userField,
}: {
  endpoint: string;
  userField: "email" | "user" | "login_id";
}) {
  const router = useRouter();
  const [identity, setIdentity] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [userField]: identity, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          withRetryAfter(
            data.error ?? "Could not sign you in.",
            res.status === 429 || res.status === 503
              ? res.headers.get("Retry-After")
              : null,
          ),
        );
        return;
      }
      router.refresh();
    } catch {
      setError("Network problem — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-4">
      <div>
        <label htmlFor="identity" className="mb-1 block text-sm text-ams-muted">
          {userField === "email" ? "Email" : userField === "login_id" ? "Login ID" : "Username"}
        </label>
        <input
          id="identity"
          type={userField === "email" ? "email" : "text"}
          autoComplete={userField === "email" ? "email" : "username"}
          value={identity}
          onChange={(e) => setIdentity(e.target.value)}
          required
          className={INPUT}
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-sm text-ams-muted">
          Password
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          className={INPUT}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-400">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || !identity || !password}
        className="w-full rounded-lg bg-ams-accent px-4 py-3 font-semibold text-ams-dark transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
