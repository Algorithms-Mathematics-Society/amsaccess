"use client";

import { useState } from "react";
import { Snowflake } from "lucide-react";
import type { Contest } from "@/lib/orgTypes";
import { freezeLabel, freezeProblem } from "@/lib/client/contestSettings.ts";
import { useConfirm } from "./ConfirmDialog";

/** When candidates stop seeing the board move, editable after creation. */
export function FreezeSettings({
  contest,
  onChanged,
}: {
  contest: Contest;
  onChanged: () => void;
}) {
  // An API that does not send the setting still accepts it, so what was just
  // saved is the only thing known about it.
  const [saved, setSaved] = useState<number | undefined>(undefined);
  const current = contest.freeze_minutes_before_end ?? saved;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, confirm] = useConfirm();

  const minutes = Number(draft);
  const blank = draft.trim() === "";
  const problem = blank ? "" : freezeProblem(minutes);
  const length =
    (Date.parse(contest.ends_at) - Date.parse(contest.starts_at)) / 60_000;

  async function save() {
    if (
      contest.status === "running" &&
      !(await confirm({
        title: "Change the freeze of a running contest?",
        body: (
          <p>
            {minutes === 0
              ? "Candidates see the live board again at once."
              : `Candidates see the board as it stood ${minutes} minutes before the end. If that moment has passed, it freezes at once.`}
          </p>
        ),
        confirmLabel: "Change freeze",
      }))
    )
      return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/org/contests/${contest.uid}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeze_minutes_before_end: minutes }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          (data as { error?: string }).error ?? "Could not save the freeze.",
        );
      }
      setSaved(minutes);
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the freeze.");
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(current === undefined ? "" : String(current));
          setError("");
          setOpen(true);
        }}
        className="inline-flex min-h-[24px] items-center gap-1.5 rounded px-2 py-0.5 text-xs text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 [@media(pointer:coarse)]:min-h-[44px]"
        title="Scoreboard freeze"
      >
        <Snowflake className="h-3.5 w-3.5" />
        {freezeLabel(current)}
      </button>
    );

  const id = `freeze-${contest.uid}`;
  return (
    <div className="w-full max-w-md rounded-lg border border-slate-200 bg-slate-50 p-3">
      <label htmlFor={id} className="text-xs text-slate-600">
        Freeze scoreboard (minutes before end)
      </label>
      <input
        id={id}
        type="number"
        min={0}
        step={1}
        value={draft}
        placeholder={current === undefined ? "Not reported" : undefined}
        onChange={(e) => setDraft(e.target.value)}
        aria-describedby={`${id}-help`}
        className="mt-0.5 block w-32 rounded border border-slate-300 px-2 py-1 text-xs"
      />
      <div id={`${id}-help`} className="mt-1.5 space-y-1 text-xs text-slate-500">
        {current === undefined && (
          <p className="text-amber-800">
            The server does not report the current freeze. Cancel keeps it;
            saving a number replaces it.
          </p>
        )}
        <p>
          Candidates stop seeing the board change. Staff keep the live board. 0
          means it never freezes.
        </p>
        <p>
          The freeze lifts by itself when the contest ends, so candidates see
          the final order from that moment.
        </p>
        {!blank && !problem && minutes > 0 && minutes >= length && (
          <p className="text-amber-800">
            This covers the whole contest, so candidates never see the board
            move.
          </p>
        )}
      </div>
      {(problem || error) && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {problem || error}
        </p>
      )}
      <div className="mt-2 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || blank || Boolean(problem)}
          className="min-h-[24px] rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]"
        >
          {busy ? "Saving…" : "Save freeze"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-[24px] rounded px-2 py-1 text-xs text-slate-600 [@media(pointer:coarse)]:min-h-[44px]"
        >
          Cancel
        </button>
      </div>
      {dialog}
    </div>
  );
}
