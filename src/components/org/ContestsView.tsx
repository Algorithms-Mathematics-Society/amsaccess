"use client";

import { useState } from "react";
import { useApiQuery, invalidate } from "@/lib/client/useApiQuery";
import { SkeletonText } from "@/components/org/Skeleton";
import { useConfirm } from "@/components/org/ConfirmDialog";
import Link from "next/link";
import {
  Archive,
  CalendarDays,
  Plus,
  Square,
  Trash2,
  Undo2,
  Users,
} from "lucide-react";
import type { Contest } from "@/lib/orgTypes";
import { formatWhen, relativeWhen, statusClass } from "@/lib/orgTypes";
import { PageBody } from "./OrgShell";
import { ContestFormatFields, DEFAULT_FORMAT, type ContestFormat } from "./ContestFormatFields";
import {
  freezeProblem,
  penaltyProblem,
  titleProblem,
} from "@/lib/client/contestSettings.ts";

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error((data as { error?: string }).error ?? "Request failed.");
  return data as T;
}

/** Local wall-clock time in the format `datetime-local` expects. */
function localInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ContestsView() {
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const url = showArchived
    ? "/api/org/contests?archived=1"
    : "/api/org/contests";
  const {
    data: contests,
    error,
    refresh,
  } = useApiQuery<Contest[]>(
    url,
    () => fetch(url, { cache: "no-store" }).then((res) => json<Contest[]>(res)),
    { staleMs: 0 },
  );
  const load = () => {
    invalidate("/api/org/contests");
    return refresh();
  };

  return (
    <PageBody>
      <div className="mb-6 flex items-center justify-between">
        <p className="text-sm text-slate-500">
          {contests === null ? (
            <SkeletonText className="w-24" />
          ) : (
            `${contests.length} contest${contests.length === 1 ? "" : "s"}`
          )}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition ${
              showArchived
                ? "bg-slate-100 text-slate-900"
                : "text-slate-500 hover:text-slate-900"
            }`}
          >
            <Archive className="h-4 w-4" />
            {showArchived ? "Showing archived" : "Show archived"}
          </button>
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            New contest
          </button>
        </div>
      </div>

      {creating && (
        <NewContestForm
          onDone={() => {
            setCreating(false);
            void load();
          }}
        />
      )}

      {error && (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {contests !== null && contests.length === 0 && !creating && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <CalendarDays className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            No contests yet
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Schedule one, add problems, and share the invite code.
          </p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {contests?.map((c) => (
          <ContestCard key={c.uid} contest={c} onChanged={load} />
        ))}
      </div>
    </PageBody>
  );
}

/**
 * One contest, with the two or three things you can do to it.
 *
 * Deliberately not a menu. Only a couple of actions make sense for any given
 * contest — you end a live one, you file a finished one, you delete one nobody
 * sat — and a menu would hide that behind a click while making every option
 * look equally reasonable.
 *
 * Deleting asks twice, and it asks using the server's own refusal: the first
 * attempt goes without `purge`, comes back naming how many submissions would
 * be destroyed, and only then offers to do it anyway. That count cannot be
 * known here, and a vague invented warning is the kind people learn to click
 * straight through.
 */
function ContestCard({
  contest: c,
  onChanged,
}: {
  contest: Contest;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [dialog, confirm] = useConfirm();

  async function act(action: string, url: string, method: "POST" | "DELETE") {
    setBusy(action);
    setError("");
    try {
      const res = await fetch(url, { method });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        // Only the server's "people submitted" refusal (409) offers a purge;
        // a timeout or an expired session must never arm the destructive path.
        if (method === "DELETE" && res.status === 409) setConfirmPurge(true);
        throw new Error(data.error ?? "Request failed.");
      }
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work.");
    } finally {
      setBusy("");
    }
  }

  async function endNow() {
    const ok = await confirm({
      title: `End ${c.title} now?`,
      body: c.is_practice ? (
        <p>
          Practice ends for everyone inside. Use Restore under Show archived to
          reopen it.
        </p>
      ) : (
        <>
          <p>Submissions close for everyone immediately. Results are kept.</p>
          <p>
            This can’t be undone. To give more time instead, use Reschedule on
            the contest page.
          </p>
        </>
      ),
      confirmLabel: c.is_practice ? "End practice" : "End contest",
      cancelLabel: "Keep running",
      danger: true,
      typeToConfirm: c.is_practice ? undefined : "END",
    });
    if (ok)
      act("end", `/api/org/contests/${c.uid}/lifecycle?action=end`, "POST");
  }

  async function remove() {
    const ok = await confirm(
      confirmPurge
        ? {
            title: `Destroy ${c.title} and every result in it?`,
            body: (
              <p>
                Submissions, results, sessions and statistics are deleted with
                it. There is no undo. Archive it instead if anyone really sat
                it.
              </p>
            ),
            confirmLabel: "Delete contest and results",
            danger: true,
            typeToConfirm: "DELETE",
          }
        : {
            title: `Delete ${c.title}?`,
            body: (
              <p>
                Its roster, invite code and problem list are removed. This only
                works if nobody has submitted; otherwise the server refuses and
                you can archive it.
              </p>
            ),
            confirmLabel: "Delete contest",
            danger: true,
          },
    );
    if (ok)
      act(
        "delete",
        `/api/org/contests/${c.uid}${confirmPurge ? "?purge=1" : ""}`,
        "DELETE",
      );
  }

  const archived = c.status === "archived";
  const running = c.status === "running";
  const runningGraded = running && !c.is_practice;

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 transition hover:border-slate-400">
      <div className="flex items-start justify-between gap-3">
        <Link
          href={`/org/contests/${c.uid}`}
          className="min-w-0 truncate text-base font-semibold text-slate-950 hover:underline"
        >
          {c.title}
        </Link>
        <span
          className={`flex-shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${statusClass(c.status)}`}
        >
          {c.status}
        </span>
      </div>

      <p className="mt-2 text-sm text-slate-500">
        {formatWhen(c.starts_at)}{" "}
        <span className="text-slate-400">({relativeWhen(c.starts_at)})</span>
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" />
          {c.problems.length} problem{c.problems.length === 1 ? "" : "s"}
        </span>
        {c.invite_code && (
          <span className="font-mono tracking-widest text-slate-700">
            {c.invite_code}
          </span>
        )}
        {c.is_practice && <span className="text-slate-400">practice</span>}
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-3">
        {running && (
          <CardAction
            icon={<Square className="h-3.5 w-3.5" />}
            label={busy === "end" ? "Ending…" : "End now"}
            hint="Stop the contest at this moment. Nothing is deleted."
            disabled={Boolean(busy)}
            onClick={endNow}
          />
        )}

        {archived ? (
          <CardAction
            icon={<Undo2 className="h-3.5 w-3.5" />}
            label={busy === "unarchive" ? "Restoring…" : "Restore"}
            hint="Put it back in the working list."
            disabled={Boolean(busy)}
            onClick={() =>
              act(
                "unarchive",
                `/api/org/contests/${c.uid}/lifecycle?action=unarchive`,
                "POST",
              )
            }
          />
        ) : (
          !runningGraded && (
            <CardAction
              icon={<Archive className="h-3.5 w-3.5" />}
              label={busy === "archive" ? "Archiving…" : "Archive"}
              hint="File it away, keeping every result. Reversible."
              disabled={Boolean(busy)}
              onClick={() =>
                act(
                  "archive",
                  `/api/org/contests/${c.uid}/lifecycle?action=archive`,
                  "POST",
                )
              }
            />
          )
        )}

        {!runningGraded && (
          <CardAction
            icon={<Trash2 className="h-3.5 w-3.5" />}
            label={
              busy === "delete"
                ? "Deleting…"
                : confirmPurge
                  ? "Delete anyway"
                  : "Delete"
            }
            hint={
              confirmPurge
                ? "Destroy the contest and every result in it. There is no undo."
                : "Delete a contest nobody sat."
            }
            danger
            disabled={Boolean(busy)}
            onClick={remove}
          />
        )}
      </div>
      {dialog}
    </div>
  );
}

function CardAction({
  icon,
  label,
  hint,
  onClick,
  disabled,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={hint}
      className={`inline-flex min-h-[24px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px] ${
        danger
          ? "text-red-600 hover:bg-red-50"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function NewContestForm({ onDone }: { onDone: () => void }) {
  // Default to a two-hour contest starting tomorrow — the shape of almost
  // every contest here, so most of the form is already right.
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState(localInputValue(tomorrow));
  const [endsAt, setEndsAt] = useState(
    localInputValue(new Date(tomorrow.getTime() + 2 * 60 * 60 * 1000)),
  );
  const [freeze, setFreeze] = useState(0);
  // Empty means "size it from the roster", which is what almost every
  // contest wants and what the placeholder says. A number here is for the
  // cases the roster cannot predict: a rehearsal, or a round whose roster
  // lands on the morning.
  const [judges, setJudges] = useState("");
  // How many people are expected. Separate from Judges on purpose: this is
  // a headcount, which staff know, and the fleet works out how many judges
  // that needs. Judges is an override for when they want to say exactly.
  const [expected, setExpected] = useState("");
  const [practice, setPractice] = useState(false);
  const [format, setFormat] = useState<ContestFormat>(DEFAULT_FORMAT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const invalidRange =
    Boolean(startsAt && endsAt) && new Date(endsAt) <= new Date(startsAt);

  const badTitle = titleProblem(title);
  const badFreeze = freezeProblem(freeze);
  const badPenalty =
    format.scoring_mode === "icpc" && penaltyProblem(format.penalty_minutes);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await json(
        await fetch("/api/org/contests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            // The inputs are local wall-clock; send an absolute instant so
            // the server never has to guess a timezone.
            starts_at: new Date(startsAt).toISOString(),
            ends_at: new Date(endsAt).toISOString(),
            freeze_minutes_before_end: freeze,
            judge_instances: judges.trim() === "" ? 0 : Number(judges),
            expected_candidates: expected.trim() === "" ? 0 : Number(expected),
            is_practice: practice,
            scoring_mode: format.scoring_mode,
            penalty_minutes: format.penalty_minutes,
            languages: format.languages,
          }),
        }),
      );
      onDone();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create the contest.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mb-6 space-y-4 rounded-xl border border-slate-200 bg-white p-5"
    >
      <div>
        <label
          htmlFor="new-contest-title"
          className="block text-sm font-medium text-slate-700"
        >
          Title
        </label>
        <input
          id="new-contest-title"
          name="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Monthly Round 1"
          autoFocus
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
        />
        {badTitle && (
          <p role="alert" className="mt-1 text-xs text-red-600">
            {badTitle}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="new-contest-starts"
            className="block text-sm font-medium text-slate-700"
          >
            Starts
          </label>
          <input
            id="new-contest-starts"
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          />
        </div>
        <div>
          <label
            htmlFor="new-contest-ends"
            className="block text-sm font-medium text-slate-700"
          >
            Ends
          </label>
          <input
            id="new-contest-ends"
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-slate-900 ${
              invalidRange ? "border-red-400" : "border-slate-300"
            }`}
          />
          {invalidRange && (
            <p className="mt-1 text-xs text-red-600">
              Must be after the start time.
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="new-contest-freeze"
            className="block text-sm font-medium text-slate-700"
          >
            Freeze scoreboard (minutes before end)
          </label>
          <input
            id="new-contest-freeze"
            type="number"
            min={0}
            value={freeze}
            onChange={(e) => setFreeze(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          />
          <p className="mt-1 text-xs text-slate-500">
            0 means the scoreboard never freezes. A freeze lifts by itself when
            the contest ends. You can change this later.
          </p>
          {badFreeze && (
            <p role="alert" className="mt-1 text-xs text-red-600">
              {badFreeze}
            </p>
          )}
        </div>
        <div>
          <label
            htmlFor="new-contest-judges"
            className="block text-sm font-medium text-slate-700"
          >
            Judges
          </label>
          <input
            id="new-contest-judges"
            type="number"
            min={1}
            value={judges}
            onChange={(e) => setJudges(e.target.value)}
            placeholder="From the roster"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          />
          <p className="mt-1 text-xs text-slate-500">
            Leave blank and the headcount decides. They start an hour before the
            contest.
          </p>
        </div>
        <div>
          <label
            htmlFor="new-contest-expected"
            className="block text-sm font-medium text-slate-700"
          >
            Expected candidates
          </label>
          <input
            id="new-contest-expected"
            type="number"
            min={1}
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            placeholder="From the roster"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          />
          <p className="mt-1 text-xs text-slate-500">
            Set this if the roster is not imported yet. Without it a contest
            with an empty roster warms one judge.
          </p>
        </div>
      </div>

      <ContestFormatFields value={format} onChange={setFormat} idPrefix="new-contest" />

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={practice}
            onChange={(e) => setPractice(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300"
          />
          Practice contest
        </label>
        {practice && (
          <p className="text-xs text-amber-700">
            A practice contest holds no judges in advance. Judges start by
            themselves while somebody is in it: one for a small group, or the
            number set above.
          </p>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={
            busy ||
            !title.trim() ||
            invalidRange ||
            Boolean(badTitle || badFreeze || badPenalty)
          }
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {busy ? "Creating…" : "Create contest"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg px-4 py-2 text-sm text-slate-500 hover:text-slate-900"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
