"use client";

import { useState } from "react";
import { DESK_API, deskRequest, errorFrom } from "@/lib/finalsDeskClient";

export default function FinalsDeskSignIn() {
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="mx-auto w-full max-w-sm px-4 py-16"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const reply = await deskRequest("POST", `${DESK_API}/login`, { user, password });
        setBusy(false);
        if (!reply?.ok) {
          setError(errorFrom(reply, "Invalid credentials."));
          return;
        }
        // A full reload, not a router refresh: the page is a server component
        // whose whole shape depends on the cookie that was just set.
        window.location.reload();
      }}
    >
      <h1 className="font-display text-2xl text-ascent-ink">Ascent &rsquo;26 &middot; the door</h1>
      <p className="mt-1 text-sm text-ascent-muted">Sign in to work the desk.</p>

      {error ? (
        <p className="mt-4 rounded-lg border border-ascent-danger/30 bg-ascent-danger-tint px-3 py-2 text-sm text-ascent-danger">
          {error}
        </p>
      ) : null}

      <label className="mt-5 block">
        <span className="mb-1 block text-xs uppercase tracking-wider text-ascent-muted">User</span>
        <input
          value={user}
          onChange={(event) => setUser(event.target.value)}
          autoComplete="username"
          className="w-full rounded-lg border border-ascent-field-border bg-ascent-field-bg px-3 py-2.5 text-base text-ascent-ink"
        />
      </label>
      <label className="mt-3 block">
        <span className="mb-1 block text-xs uppercase tracking-wider text-ascent-muted">Password</span>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          className="w-full rounded-lg border border-ascent-field-border bg-ascent-field-bg px-3 py-2.5 text-base text-ascent-ink"
        />
      </label>
      <button
        type="submit"
        disabled={busy || !user || !password}
        className="mt-5 w-full rounded-lg bg-ascent-brand px-3 py-3 text-sm font-semibold text-ascent-on-brand disabled:opacity-40"
      >
        {busy ? "Signing in\u2026" : "Sign in"}
      </button>
    </form>
  );
}
