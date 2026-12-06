"use client";

import { useState } from "react";
import type { ParticipantState } from "@/lib/server/interviewStore";
import type { InterviewSlot } from "@/lib/server/interviewSlots";

export default function SlotPicker({ initial }: { initial: ParticipantState }) {
  const [state, setState] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refetch() {
    const res = await fetch("/api/finals/interviews");
    if (res.ok) setState(await res.json());
  }

  async function book(slotId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/finals/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId }),
      });
      if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "Could not book that slot.");
      await refetch();
    } catch {
      setError("Network problem — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const mine = state.slots.find((s) => s.id === state.mySlotId);
  // Group by batch, then by day; preserves generation order.
  const groups = new Map<string, InterviewSlot[]>();
  for (const s of state.slots) {
    const key = `${s.batch}|${s.dayLabel}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }

  return (
    <div className="mt-8 space-y-8">
      {mine && (
        <section aria-live="polite" className="rounded-lg border border-ams-accent bg-ams-field p-4">
          <p className="font-semibold text-ams-heading">
            Your slot: {mine.dayLabel}, {mine.timeLabel} (Lane {mine.lane})
          </p>
          <p className="mt-1 text-sm">
            {state.myMeetLink ? (
              <a href={state.myMeetLink} target="_blank" rel="noopener" className="text-ams-accent underline">
                Join Lane {mine.lane}: {state.myMeetLink}
              </a>
            ) : (
              "Meet link will be posted here before your slot."
            )}
          </p>
        </section>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-400">
          {error}
        </p>
      )}
      {[...groups.entries()].map(([key, slots]) => {
        const [batch] = key.split("|");
        const times = [...new Set(slots.map((s) => s.timeLabel))];
        return (
          <section key={key} aria-labelledby={`g-${key}`}>
            <h2 id={`g-${key}`} className="text-lg font-semibold text-ams-heading">
              Batch {batch} · {slots[0].dayLabel}
            </h2>
            <div className="mt-3 space-y-2">
              {times.map((t) => (
                <div key={t} className="grid grid-cols-2 gap-2">
                  {slots
                    .filter((s) => s.timeLabel === t)
                    .map((s) => {
                      const isMine = s.id === state.mySlotId;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          aria-pressed={isMine}
                          disabled={busy || isMine || state.taken[s.id]}
                          onClick={() => book(s.id)}
                          className={`rounded-lg border px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed ${
                            isMine
                              ? "border-ams-accent bg-ams-accent text-ams-dark"
                              : "border-ams-border hover:border-ams-accent disabled:opacity-40"
                          }`}
                        >
                          <span className="block text-xs opacity-70">Lane {s.lane}</span>
                          {s.timeLabel}
                          {state.taken[s.id] && !isMine && <span className="sr-only"> (taken)</span>}
                        </button>
                      );
                    })}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
