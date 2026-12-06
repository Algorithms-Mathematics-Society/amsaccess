"use client";

import { useState } from "react";

type Links = { A: string | null; B: string | null };

export default function MeetLinkEditor({ initial }: { initial: Links }) {
  const [links, setLinks] = useState({ A: initial.A ?? "", B: initial.B ?? "" });
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      for (const lane of ["A", "B"] as const) {
        const res = await fetch("/api/finals/interviews/admin/links", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lane, url: links[lane].trim() }),
        });
        if (!res.ok) {
          setStatus(`Lane ${lane}: ${(await res.json().catch(() => ({}))).error ?? "save failed."}`);
          return;
        }
      }
      setStatus("Saved.");
    } catch {
      setStatus("Network problem — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-8 space-y-4">
      {(["A", "B"] as const).map((lane) => (
        <div key={lane}>
          <label htmlFor={`lane-${lane}`} className="mb-1 block text-sm text-ams-muted">
            Lane {lane} Meet link
          </label>
          <input
            id={`lane-${lane}`}
            type="url"
            value={links[lane]}
            onChange={(e) => setLinks({ ...links, [lane]: e.target.value })}
            placeholder="https://meet.google.com/…"
            required
            className="w-full rounded-lg border border-ams-border bg-ams-field px-4 py-3 text-ams-heading focus:border-ams-accent focus:outline-none focus:ring-2 focus:ring-ams-accent/30"
          />
        </div>
      ))}
      <button
        type="submit"
        disabled={busy}
        className="rounded-lg bg-ams-accent px-6 py-3 font-semibold text-ams-dark transition hover:brightness-110 disabled:opacity-40"
      >
        {busy ? "Saving…" : "Save"}
      </button>
      {status && (
        <p role="status" className="text-sm text-ams-muted">
          {status}
        </p>
      )}
    </form>
  );
}
