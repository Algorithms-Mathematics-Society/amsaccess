"use client";

import { useEffect, useState } from "react";

export default function EligibleEditor() {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState<string[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/finals/interviews/admin/eligible")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { emails: string[] }) => {
        setSaved(d.emails);
        // Prefill the box with the saved list so Save edits in place: pasting
        // a partial list into an empty box would otherwise wipe everyone else.
        setText(d.emails.join("\n"));
      })
      .catch(() => setStatus("Could not load the current list."));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/finals/interviews/admin/eligible", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setStatus(data.error ?? "save failed.");
      const list = await fetch("/api/finals/interviews/admin/eligible").then((r) => r.json());
      setSaved(list.emails);
      setStatus(`Saved ${data.count} finalists.`);
    } catch {
      setStatus("Network problem — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-4 space-y-4">
      <label htmlFor="eligible-emails" className="block text-sm text-ams-muted">
        The full finalist list, one per line (or comma/space separated). Use the login id from the contest slip, for example amritesh-jagannathan. A staff email works too. This box is the complete list, so remove a line to drop someone.
      </label>
      <textarea
        id="eligible-emails"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        className="w-full rounded-lg border border-ams-border bg-ams-field px-4 py-3 text-ams-heading focus:border-ams-accent focus:outline-none focus:ring-2 focus:ring-ams-accent/30"
      />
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
      <p className="text-sm text-ams-muted">Current list: {saved.length} finalists</p>
      <ul className="text-sm text-ams-ink">
        {saved.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
    </form>
  );
}
