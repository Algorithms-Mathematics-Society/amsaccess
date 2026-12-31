"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { MainButton } from "@/components/org/MainButton";
import { RowPager, usePagedRows } from "@/components/org/RowPager";
import { collegesOf, isFrom } from "@/lib/client/cameraWaivers";
import { runSummary, toRetry } from "@/lib/client/sendEach";
import type { SendEach, SendRun } from "@/lib/client/useSendEach";

export type SeveralRow = {
  key: string;
  name: string;
  login: string;
  colleges: string[];
  /** What is known about this one. */
  note: string;
  /** Whether the note is a sure reason to tick it. */
  marked?: boolean;
};

export const SMALL_BUTTON =
  "min-h-8 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:border-slate-900 disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]";
export const DIALOG_FIELD =
  "mt-1 min-h-9 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900 [@media(pointer:coarse)]:min-h-[44px]";
const EVERY_COLLEGE = "every";
/** Fewer than this are found by looking. */
const SEARCH_FROM = 10;

export const computers = (count: number) =>
  `${count.toLocaleString("en")} ${count === 1 ? "computer" : "computers"}`;

/** How far a run is, and afterwards what came of it, name by name. */
function RunResult({
  sending,
  run,
  verb,
  doneText,
}: {
  sending: SendEach<SeveralRow>;
  run: SendRun<SeveralRow>;
  verb: string;
  doneText: (count: number) => string;
}) {
  const sum = runSummary(run.rows);
  const region = useRef<HTMLDivElement>(null);
  // The button that started this, or "Stop", is gone or cannot be pressed now.
  // Whoever fills in the next reason meanwhile keeps their place.
  useEffect(() => {
    const at = document.activeElement;
    if (run.busy || !at || at === document.body || region.current?.contains(at))
      region.current?.focus();
  }, [run.busy]);
  const [, setNow] = useState(0);
  const { waitUntil } = run;
  const wait = Math.max(0, (waitUntil ?? 0) - Date.now());
  useEffect(() => {
    if (!waitUntil) return;
    const timer = setTimeout(
      () => setNow(waitUntil),
      // A timer cannot run longer than this.
      Math.min(2 ** 31 - 1, Math.max(0, waitUntil - Date.now()) + 50),
    );
    return () => clearTimeout(timer);
  }, [waitUntil]);
  const open = run.rows.filter(
    (row) => row.why && row.state !== "done" && row.state !== "queued",
  );
  return (
    <div
      ref={region}
      tabIndex={-1}
      role="group"
      aria-label={run.busy ? "Progress" : "Result"}
      className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 outline-none"
    >
      {run.busy ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="tabular-nums">
              {verb}: {sum.settled} of {sum.total}
            </p>
            <button
              type="button"
              onClick={sending.stop}
              className={SMALL_BUTTON}
            >
              Stop
            </button>
          </div>
          <progress
            aria-label={verb}
            max={sum.total}
            value={sum.settled}
            className="h-2 w-full accent-slate-900"
          />
          <p className="text-xs text-slate-600">
            You can close this window. It goes on as long as this page is open.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div role="status" className="space-y-1">
            {run.unread && (
              <p className="text-red-700">
                Nothing was sent, because the list of waivers could not be read
                first.
              </p>
            )}
            {!(run.unread && sum.done === 0) && (
              <p className="font-medium">
                {doneText(sum.done)}
                {sum.left > sum.unknown &&
                  ` ${computers(sum.left - sum.unknown)} not done.`}
                {sum.unknown > 0 &&
                  ` For ${computers(sum.unknown)} it is not known.`}
                {sum.skipped > 0 &&
                  ` ${computers(sum.skipped)} left out, nothing sent.`}
              </p>
            )}
            {waitUntil !== null && (
              <p>
                The server takes no more requests for now.{" "}
                {wait > 0
                  ? `It asks to wait until ${new Date(waitUntil).toLocaleTimeString()}.`
                  : waitUntil > 0
                    ? "You can try again now."
                    : "Wait a minute, then try again."}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {sum.left > 0 && (
              <MainButton
                type="button"
                onClick={sending.retry}
                disabled={wait > 0}
                className="[@media(pointer:coarse)]:min-h-[44px]"
              >
                Try again ({toRetry(run.rows).length})
              </MainButton>
            )}
            <button
              type="button"
              onClick={sending.clear}
              className={SMALL_BUTTON}
            >
              Hide this result
            </button>
          </div>
        </div>
      )}
      {open.length > 0 && (
        <ul
          aria-label="Not done"
          className="mt-3 max-h-48 divide-y divide-slate-200 overflow-y-auto border-t border-slate-200"
        >
          {open.map(({ item, why }) => (
            <li key={item.key} className="py-2 text-xs [overflow-wrap:anywhere]">
              <span className="font-medium text-slate-900">{item.name}</span>{" "}
              <span className="font-mono text-slate-500">{item.login}</span>
              <span className="block text-slate-700">{why}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Choosing several people by college and by hand, and one action for them all.
 * Nobody is ticked at first, and who arrives later never is by itself. What was
 * chosen is still there when the window was closed and is opened again.
 */
export function SeveralDialog({
  open,
  onClose,
  title,
  intro,
  rows,
  warnings = [],
  blocked,
  empty,
  about,
  quick = [],
  everyCollege,
  colleges: { loaded: collegesLoaded, failed: collegesFailed, load: readColleges },
  fields,
  missing,
  action,
  onAction,
  sending,
  verb,
  doneText,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  intro: React.ReactNode;
  rows: SeveralRow[];
  /** Who may be missing from the list, and why. */
  warnings?: string[];
  /** Why the list cannot be used yet. */
  blocked: string;
  empty: string;
  /** Under the list: who is not in it, and what a note does not say. */
  about?: React.ReactNode;
  /** Ticks everybody with this note at one press: "that reported no camera". */
  quick?: { note: string; label: string }[];
  everyCollege?: boolean;
  colleges: { loaded: boolean; failed: boolean; load: () => unknown };
  fields?: React.ReactNode;
  /** What is still to be filled in. */
  missing: string;
  action: (count: number) => string;
  /** Resolves to whether it was started. */
  onAction: (rows: SeveralRow[]) => Promise<boolean>;
  sending: SendEach<SeveralRow>;
  verb: string;
  doneText: (count: number) => string;
}) {
  const titleId = useId();
  const introId = useId();
  const collegeId = useId();
  const [college, setCollege] = useState<string | null>(
    everyCollege ? EVERY_COLLEGE : null,
  );
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [needle, setNeedle] = useState("");
  const options = useMemo(() => collegesOf(rows), [rows]);
  const inCollege = useMemo(
    () =>
      college === null
        ? []
        : college === EVERY_COLLEGE
          ? rows
          : rows.filter((row) => isFrom(row, college)),
    [rows, college],
  );
  const wanted = needle.trim().toLowerCase();
  const found = useMemo(
    () =>
      wanted
        ? inCollege.filter((row) =>
            `${row.name} ${row.login}`.toLowerCase().includes(wanted),
          )
        : inCollege,
    [inCollege, wanted],
  );
  const paged = usePagedRows(found, `${college} ${wanted}`);
  // Only who is still in the list: a tick outlives nobody.
  const chosen = inCollege.filter((row) => ticked.has(row.key));
  const busy = sending.run?.busy ?? false;
  // A new run takes the place of the result, and nobody would see who is left.
  const unfinished =
    !busy && sending.run !== null && toRetry(sending.run.rows).length > 0;

  const tick = (these: SeveralRow[], on: boolean) =>
    setTicked((before) => {
      const next = new Set(before);
      for (const { key } of these) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  const choose = (key: string) => {
    setCollege(key);
    setTicked(new Set());
    setNeedle("");
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      describedBy={introId}
      cardClassName="max-w-2xl"
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <h2
          id={titleId}
          className="min-w-0 text-base font-semibold text-slate-950"
        >
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="min-h-[24px] min-w-[24px] rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
        >
          <X className="mx-auto h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
        <div id={introId} className="mb-4 text-sm text-slate-600">
          {intro}
        </div>
        {warnings.map((warning) => (
          <p
            key={warning}
            className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            {warning}
          </p>
        ))}
        {sending.run && (
          <RunResult
            sending={sending}
            run={sending.run}
            verb={verb}
            doneText={doneText}
          />
        )}
        {blocked || rows.length === 0 ? (
          <p
            role="status"
            className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-sm text-slate-600"
          >
            {blocked || empty}
          </p>
        ) : (
          <>
            {!collegesLoaded && !collegesFailed && (
              <p role="status" className="text-sm text-slate-600">
                Reading the colleges…
              </p>
            )}
            <div
              hidden={!collegesLoaded && !collegesFailed}
              className="text-xs font-medium text-slate-700"
            >
              <label htmlFor={collegeId}>College</label>
              <select
                id={collegeId}
                value={college ?? "choose"}
                onChange={(event) => choose(event.target.value)}
                className={DIALOG_FIELD}
              >
                {everyCollege ? (
                  <option value={EVERY_COLLEGE}>
                    All colleges ({rows.length})
                  </option>
                ) : (
                  <option value="choose" disabled>
                    Choose a college
                  </option>
                )}
                {options.map(({ key, label, count }) => (
                  <option key={key} value={key}>
                    {label} ({count})
                  </option>
                ))}
                {/* Its last student was just let in; the next may come. */}
                {college !== null &&
                  college !== EVERY_COLLEGE &&
                  !options.some(({ key }) => key === college) && (
                    <option value={college}>{college || "No college"} (0)</option>
                  )}
              </select>
            </div>
            {collegesFailed && (
              <p className="mt-2 text-xs text-amber-900">
                The colleges could not be read, so some students stand under
                &quot;No college in the list&quot;.{" "}
                <button
                  type="button"
                  onClick={() => void readColleges()}
                  className="underline [@media(pointer:coarse)]:min-h-[44px]"
                >
                  Read them again
                </button>
              </p>
            )}
            {fields}
            {college !== null && (
              <div className="mt-4">
                {inCollege.length > SEARCH_FROM && (
                  <label className="mb-2 block text-xs font-medium text-slate-700">
                    Find by name or login ID
                    <input
                      type="search"
                      value={needle}
                      onChange={(event) => setNeedle(event.target.value)}
                      className={DIALOG_FIELD}
                    />
                  </label>
                )}
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={found.length === 0}
                    onClick={() => tick(found, true)}
                    className={SMALL_BUTTON}
                  >
                    Tick all {found.length}
                    {wanted && " found"}
                  </button>
                  {quick.map(({ note, label }) => {
                    const these = found.filter((row) => row.note === note);
                    return (
                      these.length > 0 && (
                        <button
                          key={note}
                          type="button"
                          onClick={() => {
                            tick(found, false);
                            tick(these, true);
                          }}
                          className={SMALL_BUTTON}
                        >
                          Tick only the {these.length} {label}
                        </button>
                      )
                    );
                  })}
                  <button
                    type="button"
                    disabled={chosen.length === 0}
                    onClick={() => tick(inCollege, false)}
                    className={SMALL_BUTTON}
                  >
                    Untick all
                  </button>
                  <span className="text-xs tabular-nums text-slate-600">
                    {chosen.length} of {inCollege.length} ticked
                  </span>
                </div>
                <RowPager paged={paged} label="Computers" />
                {found.length === 0 ? (
                  <p role="status" className="py-3 text-sm text-slate-600">
                    {wanted ? "Nobody here matches that." : empty}
                  </p>
                ) : (
                  <ul
                    aria-label="Computers"
                    className="divide-y divide-slate-100 rounded-xl border border-slate-200"
                  >
                    {paged.shown.map((row) => (
                      <li key={row.key}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2 [@media(pointer:coarse)]:min-h-[44px]">
                          <input
                            type="checkbox"
                            checked={ticked.has(row.key)}
                            onChange={(event) =>
                              tick([row], event.target.checked)
                            }
                            className="h-4 w-4 flex-shrink-0 accent-slate-900"
                          />
                          <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere] sm:flex sm:items-center sm:gap-3">
                            <span className="block min-w-0 flex-1 text-slate-900">
                              {row.name}{" "}
                              <span className="block font-mono text-xs text-slate-500">
                                {row.login}
                              </span>
                            </span>
                            <span
                              className={`mt-1 block text-xs sm:mt-0 sm:max-w-[55%] sm:text-right ${row.marked ? "font-medium text-amber-800" : "text-slate-500"}`}
                            >
                              {row.note}
                            </span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
        {!blocked && about}
      </div>
      {!blocked && rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 px-4 py-3 sm:px-5">
          <p className="min-w-0 flex-1 text-xs text-slate-600">
            {busy
              ? ""
              : unfinished
                ? 'First press "Try again" or "Hide this result" above.'
                : college === null
                  ? "Choose a college first."
                  : chosen.length === 0
                    ? "Tick the computers."
                    : missing}
          </p>
          <MainButton
            type="button"
            disabled={
              busy || unfinished || chosen.length === 0 || missing !== ""
            }
            className="[@media(pointer:coarse)]:min-h-[44px]"
            onClick={async () => {
              if (await onAction(chosen)) setTicked(new Set());
            }}
          >
            {action(chosen.length)}
          </MainButton>
        </div>
      )}
    </Modal>
  );
}
