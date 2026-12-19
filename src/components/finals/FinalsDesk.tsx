"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import TicketScanner from "@/components/finals/TicketScanner";
import {
  DESK_API,
  deskRequest,
  displayCode,
  errorFrom,
  istTime,
  roleLabel,
  type DeskCounts,
  type DeskPass,
  type DeskRole,
} from "@/lib/finalsDeskClient";

/**
 * The finals desk: everyone who is coming, and a camera pointed at their
 * tickets.
 *
 * Opens on the scanner, because on the day that is the only screen anybody
 * wants; the list is one tap away for the person who has lost their ticket.
 */

type Tab = "scan" | "people";

export default function FinalsDesk() {
  const [tab, setTab] = useState<Tab>("scan");
  const [passes, setPasses] = useState<DeskPass[] | null>(null);
  const [counts, setCounts] = useState<DeskCounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const reply = await deskRequest("GET", `${DESK_API}/passes`);
    if (!reply?.ok) {
      setError(errorFrom(reply, "Could not load the list."));
      return;
    }
    setError(null);
    setPasses((reply.body.passes ?? []) as DeskPass[]);
    setCounts((reply.body.counts ?? null) as DeskCounts | null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = useCallback(
    async (method: string, url: string, body: Record<string, unknown> | undefined, fallback: string) => {
      setBusy(true);
      setNotice(null);
      const reply = await deskRequest(method, url, body);
      setBusy(false);
      if (!reply?.ok) {
        setError(errorFrom(reply, fallback));
        return null;
      }
      setError(null);
      await load();
      return reply.body;
    },
    [load],
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 sm:px-6">
      <header className="mb-5">
        <h1 className="font-display text-2xl text-ascent-ink sm:text-3xl">Ascent &rsquo;26 &middot; the door</h1>
        <p className="mt-1 text-sm text-ascent-muted">
          Scanning a ticket marks arrival and goodies together.
        </p>
      </header>

      {counts ? <Counts counts={counts} /> : null}

      <nav className="mb-4 flex gap-1 rounded-lg bg-ascent-surface-strong p-1" role="tablist">
        {(["scan", "people"] as Tab[]).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`flex-1 rounded-md px-3 py-2.5 text-sm font-semibold transition ${
              tab === value ? "bg-ascent-brand text-ascent-on-brand" : "text-ascent-ink"
            }`}
          >
            {value === "scan" ? "Scan" : `People${passes ? ` (${passes.length})` : ""}`}
          </button>
        ))}
      </nav>

      {error ? (
        <p className="mb-4 rounded-lg border border-ascent-danger/30 bg-ascent-danger-tint px-3 py-2 text-sm text-ascent-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="mb-4 rounded-lg border border-ascent-ok/30 bg-ascent-ok-tint px-3 py-2 text-sm text-ascent-ok">
          {notice}
        </p>
      ) : null}

      {tab === "scan" ? (
        <TicketScanner onScanned={load} />
      ) : (
        <People
          passes={passes}
          busy={busy}
          act={act}
          onNotice={setNotice}
          onError={setError}
          reload={load}
        />
      )}
    </div>
  );
}

/**
 * What the mail route actually did, including what it could not do.
 *
 * A send that reports only its successes is how twenty-seven tickets go out
 * and one silently does not.
 */
function describeSend(body: Record<string, unknown>) {
  const sent = Number(body.sent ?? 0);
  const failed = (body.failed ?? []) as { name: string; error: string }[];
  const skipped = (body.skipped ?? []) as string[];
  const parts = [`Sent ${sent} ticket${sent === 1 ? "" : "s"}.`];
  if (failed.length) {
    parts.push(`Failed for ${failed.map((f) => `${f.name} (${f.error})`).join(", ")}.`);
  }
  if (skipped.length) parts.push(`No address for ${skipped.join(", ")}.`);
  return parts.join(" ");
}

function Counts({ counts }: { counts: DeskCounts }) {
  const tiles: [string, number][] = [
    ["Arrived", counts.arrived],
    ["Goodies", counts.goodies],
    ["Expected", counts.total],
  ];
  return (
    <dl className="mb-4 grid grid-cols-3 gap-2">
      {tiles.map(([label, value]) => (
        <div key={label} className="rounded-lg border border-ascent-border bg-ascent-surface px-3 py-2.5">
          <dt className="text-[11px] uppercase tracking-wider text-ascent-muted">{label}</dt>
          <dd className="font-display text-2xl text-ascent-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type ActFn = (
  method: string,
  url: string,
  body: Record<string, unknown> | undefined,
  fallback: string,
) => Promise<Record<string, unknown> | null>;

function People({
  passes,
  busy,
  act,
  onNotice,
  onError,
  reload,
}: {
  passes: DeskPass[] | null;
  busy: boolean;
  act: ActFn;
  onNotice: (value: string | null) => void;
  onError: (value: string | null) => void;
  reload: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  const shown = useMemo(() => {
    if (!passes) return [];
    const needle = query.trim().toLowerCase();
    if (!needle) return passes;
    return passes.filter(
      (row) =>
        row.display_name.toLowerCase().includes(needle) ||
        (row.email ?? "").toLowerCase().includes(needle) ||
        row.code.toLowerCase().includes(needle.replace(/\s/g, "")),
    );
  }, [passes, query]);

  const unsent = useMemo(
    () => (passes ?? []).filter((row) => row.email && !row.ticket_sent_at),
    [passes],
  );

  if (!passes) return <p className="text-sm text-ascent-muted">Loading&hellip;</p>;

  return (
    <div>
      <AddPerson act={act} onNotice={onNotice} />

      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || unsent.length === 0}
          onClick={async () => {
            const body = await act(
              "POST",
              `${DESK_API}/mail`,
              { uids: unsent.map((row) => row.uid) },
              "Could not send the tickets.",
            );
            if (body) onNotice(describeSend(body));
          }}
          className="rounded-lg bg-ascent-brand px-3 py-2 text-sm font-semibold text-ascent-on-brand disabled:opacity-40"
        >
          Mail {unsent.length} unsent ticket{unsent.length === 1 ? "" : "s"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            const body = await act("POST", `${DESK_API}/seed`, {}, "Could not seed from the roster.");
            if (body) onNotice(`Added ${body.created}, already had ${body.skipped}.`);
          }}
          className="rounded-lg border border-ascent-border-strong px-3 py-2 text-sm font-semibold text-ascent-ink disabled:opacity-40"
        >
          Sync from contest roster
        </button>
      </div>

      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search a name, an address, or a code"
        className="mb-3 w-full rounded-lg border border-ascent-field-border bg-ascent-field-bg px-3 py-2.5 text-base text-ascent-ink placeholder:text-ascent-muted"
      />

      <ul className="space-y-2">
        {shown.map((row) => (
          <PersonRow
            key={row.uid}
            row={row}
            busy={busy}
            open={editing === row.uid}
            onToggle={() => setEditing(editing === row.uid ? null : row.uid)}
            act={act}
            onNotice={onNotice}
            onError={onError}
            reload={reload}
          />
        ))}
      </ul>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-ascent-muted">Nobody matches that.</p>
      ) : null}
    </div>
  );
}

function PersonRow({
  row,
  busy,
  open,
  onToggle,
  act,
  onNotice,
}: {
  row: DeskPass;
  busy: boolean;
  open: boolean;
  onToggle: () => void;
  act: ActFn;
  onNotice: (value: string | null) => void;
  onError: (value: string | null) => void;
  reload: () => Promise<void>;
}) {
  const [name, setName] = useState(row.display_name);
  const [email, setEmail] = useState(row.email ?? "");
  const [role, setRole] = useState<DeskRole>(row.role);

  const arrived = istTime(row.arrived_at);
  const goodies = istTime(row.goodies_at);

  return (
    <li className="rounded-lg border border-ascent-border bg-ascent-surface">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-start gap-3 px-3 py-3 text-left"
      >
        <span className="mt-0.5 min-w-[2.25rem] font-mono text-xs text-ascent-muted">
          {row.serial}
        </span>
        <span className="flex-1">
          <span className="block text-base font-semibold text-ascent-ink">{row.display_name}</span>
          <span className="mt-0.5 block text-xs text-ascent-muted">
            {roleLabel(row.role)}
            {row.email ? ` · ${row.email}` : " · no address"}
          </span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            {arrived ? <Pill tone="ok">Arrived {arrived}</Pill> : null}
            {goodies ? <Pill tone="ok">Goodies {goodies}</Pill> : null}
            {row.ticket_sent_at ? <Pill tone="quiet">Ticket sent</Pill> : null}
          </span>
        </span>
        <span aria-hidden className="mt-1 text-ascent-muted">
          {open ? "−" : "+"}
        </span>
      </button>

      {open ? (
        <div className="border-t border-ascent-border px-3 py-3">
          <p className="mb-3 font-mono text-sm tracking-wider text-ascent-ink">
            {displayCode(row.code)}
          </p>
          <div className="space-y-2">
            <Field label="Name" value={name} onChange={setName} />
            <Field label="Email" value={email} onChange={setEmail} type="email" />
            <label className="block">
              <span className="mb-1 block text-xs uppercase tracking-wider text-ascent-muted">
                Admits
              </span>
              <select
                value={role}
                onChange={(event) => setRole(event.target.value as DeskRole)}
                className="w-full rounded-lg border border-ascent-field-border bg-ascent-field-bg px-3 py-2.5 text-base text-ascent-ink"
              >
                <option value="attendee">Attendee</option>
                <option value="finalist">Finale participant</option>
              </select>
            </label>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const payload: Record<string, unknown> = { display_name: name, role };
                if (email.trim()) payload.email = email.trim();
                const body = await act(
                  "PATCH",
                  `${DESK_API}/passes/${row.uid}`,
                  payload,
                  "Could not save that.",
                );
                if (body) onNotice("Saved.");
              }}
              className="rounded-lg bg-ascent-brand px-3 py-2 text-sm font-semibold text-ascent-on-brand disabled:opacity-40"
            >
              Save
            </button>
            <a
              href={`${DESK_API}/ticket/${row.uid}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-ascent-border-strong px-3 py-2 text-sm font-semibold text-ascent-ink"
            >
              Ticket PDF
            </a>
            {row.email ? (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const body = await act(
                    "POST",
                    `${DESK_API}/mail`,
                    { uids: [row.uid] },
                    "Could not send that ticket.",
                  );
                  if (body) onNotice(describeSend(body));
                }}
                className="rounded-lg border border-ascent-border-strong px-3 py-2 text-sm font-semibold text-ascent-ink disabled:opacity-40"
              >
                {row.ticket_sent_at ? "Resend ticket" : "Mail ticket"}
              </button>
            ) : null}
            {arrived || goodies ? (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const body = await act(
                    "PATCH",
                    `${DESK_API}/passes/${row.uid}`,
                    { clear_marks: true },
                    "Could not undo that.",
                  );
                  if (body) onNotice(`Cleared the marks on ${row.display_name}.`);
                }}
                className="rounded-lg border border-ascent-border-strong px-3 py-2 text-sm font-semibold text-ascent-ink disabled:opacity-40"
              >
                Undo scan
              </button>
            ) : null}
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                // A pass is a person who was told they could come. Removing one
                // by accident at the door is worse than one extra tap.
                if (!window.confirm(`Remove ${row.display_name} from the list?`)) return;
                const body = await act(
                  "DELETE",
                  `${DESK_API}/passes/${row.uid}`,
                  undefined,
                  "Could not remove them.",
                );
                if (body) onNotice(`Removed ${row.display_name}.`);
              }}
              className="rounded-lg border border-ascent-danger/40 px-3 py-2 text-sm font-semibold text-ascent-danger disabled:opacity-40"
            >
              Remove
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function AddPerson({ act, onNotice }: { act: ActFn; onNotice: (value: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  // Attendee by default: a finalist is already on the contest roster and
  // arrives through the sync, so anyone typed in by hand is almost always not one.
  const [role, setRole] = useState<DeskRole>("attendee");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-3 w-full rounded-lg border border-dashed border-ascent-border-strong px-3 py-2.5 text-sm font-semibold text-ascent-ink"
      >
        Add someone
      </button>
    );
  }

  return (
    <div className="mb-3 rounded-lg border border-ascent-border bg-ascent-surface p-3">
      <div className="space-y-2">
        <Field label="Name" value={name} onChange={setName} />
        <Field label="Email (optional)" value={email} onChange={setEmail} type="email" />
        <label className="block">
          <span className="mb-1 block text-xs uppercase tracking-wider text-ascent-muted">Admits</span>
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as DeskRole)}
            className="w-full rounded-lg border border-ascent-field-border bg-ascent-field-bg px-3 py-2.5 text-base text-ascent-ink"
          >
            <option value="attendee">Attendee</option>
            <option value="finalist">Finale participant</option>
          </select>
        </label>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={!name.trim()}
          onClick={async () => {
            const payload: Record<string, unknown> = { display_name: name.trim(), role };
            if (email.trim()) payload.email = email.trim();
            const body = await act("POST", `${DESK_API}/passes`, payload, "Could not add them.");
            if (body) {
              onNotice(`Added ${name.trim()}.`);
              setName("");
              setEmail("");
              setOpen(false);
            }
          }}
          className="rounded-lg bg-ascent-brand px-3 py-2 text-sm font-semibold text-ascent-on-brand disabled:opacity-40"
        >
          Add
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg border border-ascent-border-strong px-3 py-2 text-sm font-semibold text-ascent-ink"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs uppercase tracking-wider text-ascent-muted">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        // text-base, not text-sm: iOS Safari zooms the whole page on focus for
        // anything under 16px, and a zoomed page at a door is unusable.
        className="w-full rounded-lg border border-ascent-field-border bg-ascent-field-bg px-3 py-2.5 text-base text-ascent-ink"
      />
    </label>
  );
}

function Pill({ tone, children }: { tone: "ok" | "quiet"; children: React.ReactNode }) {
  const styles =
    tone === "ok"
      ? "border-ascent-ok/30 bg-ascent-ok-tint text-ascent-ok"
      : "border-ascent-border bg-ascent-surface-strong text-ascent-muted";
  return (
    <span className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${styles}`}>
      {children}
    </span>
  );
}
