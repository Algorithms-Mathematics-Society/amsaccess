"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, ExternalLink, Inbox, Loader2, X } from "lucide-react";
import { useWaitingOnStaff } from "./LiveStatusStrip";
import { useConfirm } from "./ConfirmDialog";
import { startOrgSupportPolling } from "@/lib/client/orgPolling";
import type { SupportSummary } from "@/lib/client/support";
import { gateDoubts, type EntryGate } from "@/lib/client/entryGate";
import {
  groupAppReports,
  helpMayBeMissing,
  INBOX_KINDS,
  loadContestTickets,
  mergeIssues,
  readAppReports,
  type InboxItem,
  type InboxKind,
  type ReadinessRow,
} from "@/lib/client/issuesInbox";

const KIND_LABELS: Record<InboxKind, string> = {
  resume: "Re-entry",
  incident: "Help",
  entry: "Entry gate",
  ticket: "Support",
  program: "Program open",
};

const NO_TICKETS: SupportSummary[] = [];

const chip = (on: boolean) =>
  `rounded-lg px-3 py-1.5 text-xs font-medium ${on ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700 hover:border-slate-900"}`;

/** What the entry gate's lists cannot tell right now. */
export function GateDoubts({ gate }: { gate: EntryGate }) {
  return gateDoubts(gate).map((doubt) => (
    <p
      key={doubt}
      className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
    >
      {doubt}
    </p>
  ));
}

/**
 * Everything waiting on staff for this contest, in one list: re-entry
 * requests, help requests, entry-gate blocks and this contest's support
 * tickets. Re-entries and help come from the shared notification store and
 * entry-gate reports from the panel, so this adds only the ticket read.
 */
export function IssuesInbox({
  contestUid,
  enabled,
  active,
  gate,
  renderEntryAction,
  renderPerson,
}: {
  contestUid: string;
  enabled: boolean;
  active: boolean;
  gate: EntryGate;
  renderEntryAction: (row: ReadinessRow) => React.ReactNode;
  renderPerson: (displayName: string, loginId: string) => React.ReactNode;
}) {
  const readiness = gate.readiness.rows;
  const overrides = gate.overrides.rows;
  const { feed, waiting, openHelp } = useWaitingOnStaff(contestUid, enabled);
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [kind, setKind] = useState<InboxKind | "all">("all");
  const [tickets, setTickets] = useState<{
    status: string;
    items: SupportSummary[];
  } | null>(null);
  const [ticketError, setTicketError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [dialog, confirm] = useConfirm();
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!enabled || !active) return;
    let stopped = false;
    const stop = startOrgSupportPolling(
      async (signal) => {
        try {
          const items = await loadContestTickets(contestUid, status, signal);
          if (stopped) return;
          setTickets({ status, items });
          setTicketError("");
        } catch (e) {
          if (!stopped)
            setTicketError(
              e instanceof Error
                ? e.message
                : "Support tickets could not be loaded.",
            );
          throw e;
        }
      },
      { minimumMs: 30000, maximumMs: 45000 },
    );
    return () => {
      stopped = true;
      stop();
    };
  }, [contestUid, enabled, active, status]);

  const ticketRows = tickets?.status === status ? tickets.items : NO_TICKETS;
  // Recomputed with each feed or report change; the clock only matters for waiver expiry.
  const items = useMemo(
    () =>
      mergeIssues({
        raw: feed.raw,
        readiness,
        overrides,
        tickets: ticketRows,
        now: Date.now(),
      }),
    [feed.raw, readiness, overrides, ticketRows],
  );
  const inStatus = useMemo(
    () => items.filter((item) => item.open === (status === "open")),
    [items, status],
  );
  const counts = useMemo(() => {
    const result: Record<InboxKind, number> = {
      resume: 0,
      incident: 0,
      entry: 0,
      ticket: 0,
      program: 0,
    };
    for (const item of inStatus) result[item.kind]++;
    // Same numbers as the status strip, from the same count.
    if (status === "open")
      Object.assign(result, { resume: waiting, incident: openHelp });
    return result;
  }, [inStatus, status, waiting, openHelp]);
  const shown =
    kind === "all" ? inStatus : inStatus.filter((item) => item.kind === kind);
  const mayMiss = helpMayBeMissing(feed.raw);
  const reports = useMemo(() => {
    const all = readAppReports(feed.raw).others;
    return {
      open: all.filter((item) => item.status !== "resolved"),
      resolved: all.filter((item) => item.status === "resolved"),
    };
  }, [feed.raw]);
  const listed = reports[status];
  const groups = useMemo(() => groupAppReports(listed), [listed]);
  const total = INBOX_KINDS.reduce((sum, k) => sum + counts[k], 0);

  async function decide(
    item: InboxItem,
    action: "approve-resume" | "reject-resume" | "resolve-incident",
  ) {
    if (
      action === "reject-resume" &&
      !(await confirm({
        title: `Refuse ${item.person}'s re-entry?`,
        body: (
          <p>
            They stay locked out of this contest. They can send a new request if
            they try again.
          </p>
        ),
        confirmLabel: "Refuse re-entry",
        danger: true,
      }))
    )
      return;
    try {
      await feed.act(item.id, action);
      setAnnouncement(
        action === "approve-resume"
          ? `${item.person} can re-enter.`
          : action === "reject-resume"
            ? `Refused ${item.person}'s re-entry.`
            : item.kind === "program"
              ? `Report on a program of ${item.person} resolved.`
              : `Help request from ${item.person} resolved.`,
      );
      list.current?.focus();
    } catch {
      // The store keeps the error on the item; it is shown inline.
    }
  }

  async function clearReports() {
    const wanted = reports.open;
    if (
      !(await confirm({
        title: `Clear ${wanted.length} ${wanted.length === 1 ? "report" : "reports"} of the app?`,
        body: (
          <p>
            They are marked resolved for all staff and stay on each
            person&apos;s profile. What candidates wrote and programs that are
            still open are not touched.
          </p>
        ),
        confirmLabel: "Clear the reports",
      }))
    )
      return;
    setClearing(true);
    const { done, left } = await feed.resolveAll(
      wanted.map((item) => `incident:${item.uid}`),
    );
    setClearing(false);
    setAnnouncement(
      left > 0
        ? `Cleared ${done}. ${left} could not be cleared; try again.`
        : `Cleared ${done} ${done === 1 ? "report" : "reports"} of the app.`,
    );
    setClearError(
      left > 0 ? `${left} could not be cleared. Try again in a moment.` : "",
    );
    heading.current?.focus();
  }

  const empty = !enabled
    ? "Not shown for your role. Ask an admin for contest staff access."
    : feed.errors.length > 0 || ticketError || gateDoubts(gate).length > 0
      ? "Could not confirm whether anything is waiting. Retrying automatically."
      : feed.loading ||
          (active && (tickets?.status !== status || !gate.readiness.loaded))
        ? "Loading…"
        : status === "open"
          ? kind === "all"
            ? "Nothing is waiting on staff."
            : "No matching open issues."
          : "Nothing resolved yet.";

  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
    >
      {dialog}
      <h3
        id={titleId}
        ref={heading}
        tabIndex={-1}
        className="mb-2 flex focus:outline-none flex-wrap items-center gap-2 text-base font-semibold text-slate-900"
      >
        <Inbox className="h-4 w-4" aria-hidden="true" />
        Issues waiting on staff
        {status === "open" && total > 0 && (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
            {total}
          </span>
        )}
      </h3>
      <p className="mb-4 max-w-4xl text-sm leading-relaxed text-slate-500">
        Re-entry requests, help requests, entry-gate blocks, this
        contest&apos;s support tickets and programs still open, most urgent
        first. Approving a re-entry
        issues a 15-minute window to rejoin; it does not reopen a submitted
        session or give extra time.
      </p>
      <div className="mb-3 flex flex-wrap gap-2">
        <div role="group" aria-label="Status" className="flex gap-1">
          {(["open", "resolved"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
              className={chip(status === value)}
            >
              {value === "open" ? "Open" : "Resolved"}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Type" className="flex flex-wrap gap-1">
          <button
            type="button"
            aria-pressed={kind === "all"}
            onClick={() => setKind("all")}
            className={chip(kind === "all")}
          >
            All <span className="tabular-nums">{total}</span>
          </button>
          {INBOX_KINDS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
              className={chip(kind === value)}
            >
              {KIND_LABELS[value]}{" "}
              <span className="tabular-nums">
                {value === "entry" && !gate.readiness.loaded
                  ? "?"
                  : counts[value]}
              </span>
            </button>
          ))}
        </div>
      </div>
      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </p>
      {ticketError && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Support tickets could not be loaded: {ticketError}
        </p>
      )}
      {enabled && <GateDoubts gate={gate} />}
      {mayMiss && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          An older request for help may be missing here. The server sends only
          200 entries, and the exam app fills them with reports of its own.
          Clear those reports below to see what is behind them.
        </p>
      )}
      {shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-sm text-slate-500">
          {empty}
        </p>
      ) : (
        <ul
          ref={list}
          tabIndex={-1}
          aria-labelledby={titleId}
          className="space-y-2 focus:outline-none"
        >
          {shown.map((item) => {
            const busy = feed.busyIds.has(item.id);
            const error = feed.actionErrors[item.id];
            return (
              <li
                key={item.id}
                className={`rounded-xl border bg-white p-4 ${!item.open ? "border-slate-300" : item.kind === "resume" ? "border-red-300" : "border-amber-300"}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">
                      {item.remote ? "Remote desktop" : KIND_LABELS[item.kind]}
                      {!item.open && ` · ${item.status.replaceAll("_", " ")}`}
                    </p>
                    <p className="text-sm font-medium text-slate-900">
                      {renderPerson(item.person, item.loginId)}{" "}
                      {item.loginId && (
                        <span className="break-all font-mono text-xs text-slate-400">
                          {item.loginId}
                        </span>
                      )}
                    </p>
                    <p className="mt-1 break-words text-sm text-slate-700">
                      {item.detail}
                    </p>
                    <p className="mt-1 break-words text-xs text-slate-500">
                      <time dateTime={item.at}>
                        {new Date(item.at).toLocaleTimeString()}
                      </time>
                      {item.meta && ` · ${item.meta}`}
                    </p>
                  </div>
                  <div className="flex w-full flex-shrink-0 gap-2 xl:w-auto">
                    {item.open && item.kind === "resume" && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(item, "approve-resume")}
                          className="min-h-11 xl:min-h-0 inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40 xl:flex-none xl:py-1.5"
                        >
                          {busy ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          Let them back in
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void decide(item, "reject-resume")}
                          className="min-h-11 xl:min-h-0 inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2.5 text-xs text-slate-700 hover:border-slate-900 disabled:opacity-40 xl:flex-none xl:py-1.5"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Refuse
                        </button>
                      </>
                    )}
                    {item.open &&
                      !item.remote &&
                      (item.kind === "incident" ||
                        item.kind === "program") && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void decide(item, "resolve-incident")}
                        className="min-h-11 xl:min-h-0 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2.5 text-xs text-slate-700 hover:border-slate-900 disabled:opacity-40 xl:w-auto xl:py-1.5"
                      >
                        {busy ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Mark resolved
                      </button>
                    )}
                    {item.open &&
                      item.kind === "entry" &&
                      (() => {
                        const row = readiness.find(
                          (r) => `entry:${r.uid}` === item.id,
                        );
                        return row ? renderEntryAction(row) : null;
                      })()}
                    {item.kind === "ticket" && (
                      <Link
                        href={`/org/support?t=${item.uid}`}
                        className="min-h-11 xl:min-h-0 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2.5 text-xs text-slate-700 hover:border-slate-900 xl:w-auto xl:py-1.5"
                      >
                        <ExternalLink
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Open ticket
                        <span className="sr-only"> from {item.person}</span>
                      </Link>
                    )}
                  </div>
                </div>
                {error && (
                  <p role="alert" className="mt-2 text-xs text-red-700">
                    {error}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {listed.length > 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60">
          <details>
            <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900">
              Reported by the app, {listed.length}{" "}
              <span className="font-normal text-slate-500">
                microphone, camera, sleep, closed programs: nobody is waiting
              </span>
            </summary>
            <ul
              aria-label="Reported by the app"
              className="max-h-80 divide-y divide-slate-100 overflow-y-auto border-t border-slate-200 bg-white px-4"
            >
              {groups.map((group) => (
                <li
                  key={group.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm"
                >
                  <span className="min-w-0 text-slate-700 [overflow-wrap:anywhere]">
                    {renderPerson(group.person, group.loginId)}
                    {": "}
                    {group.text}
                  </span>
                  <span className="text-xs tabular-nums text-slate-500">
                    {group.count > 1 && `${group.count} times, last `}
                    <time dateTime={group.latest}>
                      {new Date(group.latest).toLocaleTimeString()}
                    </time>
                  </span>
                </li>
              ))}
            </ul>
          </details>
          {status === "open" && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-200 px-4 py-3">
              <button
                type="button"
                disabled={clearing}
                onClick={() => void clearReports()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:border-slate-900 disabled:opacity-50 xl:min-h-8"
              >
                {clearing && (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                {clearing
                  ? "Clearing…"
                  : `Clear the app’s reports (${listed.length})`}
              </button>
              {clearError && (
                <p role="alert" className="text-xs text-red-700">
                  {clearError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
