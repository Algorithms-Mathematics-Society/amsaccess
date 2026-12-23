"use client";

import { useState } from "react";
import type { Contest, ContestProblem } from "@/lib/orgTypes";
import { problemPatches } from "@/lib/client/problemEdit.ts";
import { useConfirm } from "./ConfirmDialog";

const input =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900";
const labelClass = "block text-xs font-medium text-slate-700";

/** A limit left blank is not sent. */
export function limitValue(text: string): number | undefined {
  return text.trim() === "" ? undefined : Number(text);
}

/** Label, score, order and limits of a problem already in the contest. */
export function ContestProblemEditor({
  contest,
  problem,
  onSaved,
  onClose,
}: {
  contest: Contest;
  problem: ContestProblem;
  onSaved: () => void;
  onClose: () => void;
}) {
  const id = `edit-${problem.uid}`;
  const [label, setLabel] = useState(problem.label);
  const [score, setScore] = useState(String(problem.score));
  const [index, setIndex] = useState(() =>
    Math.max(0, contest.problems.findIndex((p) => p.uid === problem.uid)),
  );
  const [time, setTime] = useState("");
  const [memory, setMemory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, confirm] = useConfirm();

  const taken = contest.problems.some(
    (p) => p.uid !== problem.uid && p.label === label.trim(),
  );
  const whole = (text: string) => /^\d+$/.test(text.trim());
  const invalid =
    !label.trim() ||
    taken ||
    !whole(score) ||
    (time.trim() !== "" && !whole(time)) ||
    (memory.trim() !== "" && !whole(memory));
  const patches = invalid
    ? []
    : problemPatches(contest.problems, problem.uid, {
        label: label.trim(),
        score: Number(score),
        index,
        timeLimitMs: limitValue(time),
        memoryLimitMb: limitValue(memory),
      });

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!patches.length) return onClose();
    const running = contest.status === "running";
    if (running || contest.status === "ended") {
      const own = patches.find((p) => p.uid === problem.uid)?.body ?? {};
      const ok = await confirm({
        title: running
          ? `Change problem ${problem.label} while the contest is running?`
          : `Change problem ${problem.label} after the contest has ended?`,
        body: (
          <>
            {"score" in own && (
              <p>
                {contest.scoring_mode === "ioi"
                  ? "New submissions are scored out of the new total. Check the leaderboard afterwards: if earlier submissions still show their old points, use Rejudge on the Submissions tab."
                  : "The leaderboard is recalculated for everyone at once."}
              </p>
            )}
            {("label" in own || patches.some((p) => "position" in p.body)) && (
              <p>
                {running
                  ? "Candidates see the new label and order while they work."
                  : "The standings show the new label and order."}
              </p>
            )}
            {("custom_time_limit_ms" in own ||
              "custom_memory_limit_mb" in own) && (
              <p>
                New limits apply to submissions judged from now on. Earlier
                verdicts stay as they are.
              </p>
            )}
          </>
        ),
        confirmLabel: "Save changes",
      });
      if (!ok) return;
    }
    setBusy(true);
    setError("");
    let saved = 0;
    try {
      for (const { uid, body } of patches) {
        const res = await fetch(
          `/api/org/contests/${contest.uid}/problems/${uid}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(
            (data as { error?: string }).error ?? "Could not save the problem.",
          );
        }
        saved += 1;
      }
      onSaved();
      onClose();
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : "Could not save the problem.";
      setError(
        saved
          ? `${reason} Part of the change was saved. Check the order below and save again.`
          : reason,
      );
      if (saved) onSaved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form onSubmit={save} className="space-y-3 bg-slate-50 px-4 py-4">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div>
            <label htmlFor={`${id}-label`} className={labelClass}>
              Label
            </label>
            <input
              id={`${id}-label`}
              value={label}
              onChange={(e) => setLabel(e.target.value.toUpperCase().slice(0, 8))}
              className={input}
            />
            {taken && (
              <p className="mt-1 text-xs text-red-600">
                That label is already used.
              </p>
            )}
          </div>
          <div>
            <label htmlFor={`${id}-score`} className={labelClass}>
              Score
            </label>
            <input
              id={`${id}-score`}
              type="number"
              min={0}
              step={1}
              value={score}
              onChange={(e) => setScore(e.target.value)}
              className={input}
            />
          </div>
          <div>
            <label htmlFor={`${id}-order`} className={labelClass}>
              Order
            </label>
            <select
              id={`${id}-order`}
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
              className={input}
            >
              {contest.problems.map((p, i) => (
                <option key={p.uid} value={i}>
                  {i + 1} of {contest.problems.length}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-time`} className={labelClass}>
              Time limit (ms)
            </label>
            <input
              id={`${id}-time`}
              type="number"
              min={0}
              step={1}
              value={time}
              placeholder={
                problem.time_limit_ms ? `Now ${problem.time_limit_ms}` : "Default"
              }
              onChange={(e) => setTime(e.target.value)}
              className={input}
            />
          </div>
          <div>
            <label htmlFor={`${id}-memory`} className={labelClass}>
              Memory limit (MB)
            </label>
            <input
              id={`${id}-memory`}
              type="number"
              min={0}
              step={1}
              value={memory}
              placeholder={
                problem.memory_limit_mb
                  ? `Now ${problem.memory_limit_mb}`
                  : "Default"
              }
              onChange={(e) => setMemory(e.target.value)}
              className={input}
            />
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Leave a limit blank to keep it, or enter 0 to go back to the
          package&apos;s own limit. Use whole numbers.
        </p>
        {error && (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={busy || invalid}
            className="min-h-8 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
          >
            {busy ? "Saving…" : "Save problem"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-8 rounded-lg px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
          >
            Cancel
          </button>
        </div>
      </form>
      {/* Outside the form: a dialog form nested in it would reload the page. */}
      {dialog}
    </>
  );
}
