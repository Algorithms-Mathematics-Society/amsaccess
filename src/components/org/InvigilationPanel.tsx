"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOrgNotifications } from "@/lib/client/useOrgNotifications";
import type { SessionRow } from "@/lib/client/orgNotifications";
import { useOrgDesktopLayout } from "@/lib/client/useOrgDesktopLayout";
import { reportOrgResponse, startOrgPolling } from "@/lib/client/orgPolling";
import { useOrgReadTask } from "@/lib/client/useOrgReadTask";
import { readWholeList, totalCount } from "@/lib/client/wholeList";
import {
  ROWS_AT_ONCE,
  SETUP_CHECKS,
  stoppedInSetup,
  UNREAD_GATE,
  WAIVERS_AT_ONCE,
  type EntryGate,
  type GateList,
} from "@/lib/client/entryGate";
import { entriesLabel, idleLabel } from "@/lib/client/personPanel";
import { minutesLate } from "@/lib/invigilation-timeline";
import { gateCheckLabel } from "@/lib/invigilation-words";
import {
  ROWS_PER_PAGE,
  RowPager,
  usePagedRows,
} from "@/components/org/RowPager";
import { ParticipantModal } from "@/components/org/ParticipantModal";
import { GateDoubts, IssuesInbox } from "@/components/org/IssuesInbox";
import {
  failedDetail,
  remoteNow,
  type Override,
  type ReadinessRow,
} from "@/lib/client/issuesInbox";
import { AlertTriangle, MonitorCheck, ShieldOff, Users, X } from "lucide-react";

/** How long a session may go unheard from before it is worth looking at. */
const QUIET_AFTER_SECONDS = 120;

// Staff watch this during a contest, so it must be current — but it is one
// screen among several, so not aggressively so.
const POLL_MS = 10_000;

const isRunning = (row: SessionRow) =>
  row.status === "active" || row.status === "pending";
const isQuiet = (row: SessionRow) =>
  isRunning(row) &&
  (row.idle_seconds === null || row.idle_seconds >= QUIET_AFTER_SECONDS);

/** Questions the live table can answer by itself. None says anything about a person. */
const FILTERS = {
  remote: {
    label: "Remote desktop",
    test: (row: SessionRow) => remoteNow(row)?.still_open === true,
  },
  quiet: { label: "Quiet", test: isQuiet },
  waiting: {
    label: "Waiting to re-enter",
    test: (row: SessionRow) => row.resume_pending,
  },
  reopened: {
    label: "Reopened",
    test: (row: SessionRow) => row.resume_count > 0,
  },
  photo: {
    label: "No entry photo",
    test: (row: SessionRow) => row.started_at !== null && !row.has_entry_photo,
  },
} as const;
type Filter = keyof typeof FILTERS;
const FILTER_KEYS = Object.keys(FILTERS) as Filter[];

const WHAT: Record<keyof EntryGate, string> = {
  readiness: "device reports",
  overrides: "waivers",
};

const device = (row: ReadinessRow) =>
  [row.os_name, row.app_version && `app ${row.app_version}`]
    .filter(Boolean)
    .join(" · ");
const words = (checks: string[]) => checks.map(gateCheckLabel).join(", ");

/** The result of one device's own checks: passed, failed, and what it cannot check at all. */
function GateResult({ row }: { row: ReadinessRow }) {
  const unsupported = row.unsupported_checks ?? [];
  return (
    <div className="space-y-1 text-xs">
      {row.passed ? (
        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-700">
          ready
        </span>
      ) : (
        <p className="flex items-start gap-1.5 text-amber-800">
          <AlertTriangle
            aria-hidden="true"
            className="mt-px h-3.5 w-3.5 flex-shrink-0"
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            Failed: {words(row.failed_checks) || "no reason given"}
            {row.failed_checks.map((check) => {
              const detail = failedDetail(row, check);
              return (
                detail && (
                  <span key={check} className="block text-slate-600">
                    {detail}
                  </span>
                )
              );
            })}
          </span>
        </p>
      )}
      {unsupported.length > 0 && (
        <p className="text-slate-600 [overflow-wrap:anywhere]">
          Could not check: {words(unsupported)}
        </p>
      )}
    </div>
  );
}

/** Nothing at all when the API does not send it or nothing is open. */
function RemoteNow({ row }: { row: SessionRow }) {
  const remote = remoteNow(row);
  if (!remote) return null;
  const since = new Date(remote.started_at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  return remote.still_open ? (
    <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
      remote desktop since {since}
    </span>
  ) : (
    <span className="block text-xs text-slate-500">
      remote desktop from {since}, end not known: the app was restarted
    </span>
  );
}

async function json<T>(res: Response, signal?: AbortSignal): Promise<T> {
  if (!signal?.aborted) reportOrgResponse(res.status);
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error((data as { error?: string }).error ?? "Request failed.");
  return data as T;
}

/**
 * The face beside the name.
 *
 * Small on purpose. An invigilator scanning a room of a thousand rows is
 * looking for the one that is wrong, and a wall of 200px portraits is harder
 * to scan than a column of thumbnails, not easier. The full-size pair is one
 * click away, which is where an actual identity decision gets made.
 */
function IdentityThumb({
  contestUid,
  row,
  onOpen,
}: {
  contestUid: string;
  row: SessionRow;
  onOpen: () => void;
}) {
  // "No photo" is a finding, not an empty cell: it is what a session looks
  // like when the camera never delivered, which is itself worth a second
  // look. It must not be drawn as a blank avatar that reads as "loading".
  if (!row.has_entry_photo) {
    return (
      <span
        title="No entry photo was captured for this session."
        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-slate-300 text-[10px] font-medium uppercase tracking-wide text-slate-400"
      >
        none
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${row.display_name || row.login_id} at check-in. Click to compare with their exit photo.`}
      className="group relative inline-flex h-9 w-9 overflow-hidden rounded-full ring-1 ring-slate-200 transition hover:ring-2 hover:ring-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/org/contests/${contestUid}/invigilation/photo/${row.uid}/entry`}
        alt={`${row.display_name || row.login_id} at check-in`}
        loading="lazy"
        className="h-full w-full object-cover"
      />
    </button>
  );
}

/**
 * Entry beside exit, which is the comparison that answers the question.
 *
 * One photo proves somebody sat down. Two photos side by side are what shows
 * whether the same person was there at the end, which is the swap this was
 * built to catch. They are shown at equal size for that reason: the eye
 * compares them directly rather than treating one as the subject and the
 * other as a detail.
 */
function IdentityDialog({
  contestUid,
  row,
  onClose,
}: {
  contestUid: string;
  row: SessionRow;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const frames: {
    kind: "entry" | "exit";
    label: string;
    has: boolean;
    at: string | null;
  }[] = [
    {
      kind: "entry",
      label: "At check-in",
      has: row.has_entry_photo,
      at: row.entry_photo_at,
    },
    {
      kind: "exit",
      label: "At the end",
      has: row.has_exit_photo,
      at: row.exit_photo_at,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Identity photos for ${row.display_name || row.login_id}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      onClick={onClose}
    >
      {/* On a phone the two photos stack, which is taller than the screen,
          so the card scrolls inside the overlay instead of losing its top. */}
      <div
        className="max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl xl:max-h-none xl:overflow-visible"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900">
              {row.display_name || "Unknown"}
            </h3>
            <p className="break-all font-mono text-xs text-slate-500">
              {row.login_id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[24px] min-w-[24px] rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {frames.map((frame) => (
            <figure key={frame.kind} className="space-y-2">
              <div className="aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {frame.has ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`/api/org/contests/${contestUid}/invigilation/photo/${row.uid}/${frame.kind}`}
                    alt={`${row.display_name || row.login_id} ${frame.label.toLowerCase()}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-4 text-center">
                    <span className="text-sm font-medium text-slate-500">
                      No photo
                    </span>
                    <span className="text-xs text-slate-400">
                      {frame.kind === "entry"
                        ? "The camera never delivered a frame at check-in."
                        : "This session has not ended, or ended without one."}
                    </span>
                  </div>
                )}
              </div>
              <figcaption className="flex items-baseline justify-between text-xs">
                <span className="font-medium text-slate-700">
                  {frame.label}
                </span>
                <span className="text-slate-400">
                  {frame.at ? new Date(frame.at).toLocaleTimeString() : "—"}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
          <span>
            State:{" "}
            <span className="font-medium text-slate-700">{row.status}</span>
          </span>
          <span>Last contact: {idleLabel(row.idle_seconds)}</span>
          {row.violation_count > 0 && (
            <span>{entriesLabel(row.violation_count)}</span>
          )}
          {row.resume_count > 0 && <span>reopened {row.resume_count}×</span>}
        </div>
      </div>
    </div>
  );
}

export function InvigilationPanel({
  contestUid,
  startsAt,
  notificationsEnabled = true,
  active = true,
}: {
  contestUid: string;
  /** Left out for a practice contest, where nobody can be late. */
  startsAt?: string;
  notificationsEnabled?: boolean;
  active?: boolean;
}) {
  const notifications = useOrgNotifications(contestUid, notificationsEnabled);
  const { sessions } = notifications.raw;
  const desktop = useOrgDesktopLayout();
  // Which candidate's photos are open, by session uid. Held here rather than
  // in the row so the dialog survives the ten-second roster refresh --
  // otherwise it closed itself under the invigilator every poll.
  const [photoRowUid, setPhotoRowUid] = useState<string | null>(null);
  // Opened over the contest instead of navigating away: /org/participants
  // belongs to the Students section, so Back from there abandons the contest.
  const [openParticipant, setOpenParticipant] = useState<string | null>(null);
  const [gate, setGate] = useState(UNREAD_GATE);
  const readiness = gate.readiness.rows;
  const overrides = gate.overrides.rows;
  const pagedReports = usePagedRows(readiness);
  // Resolved from the live list rather than copied on click, so an open
  // dialog picks up the exit photo the moment that candidate finishes
  // instead of showing the roster as it was ten seconds ago.
  const photoRow = useMemo(
    () => sessions.find((row) => row.uid === photoRowUid) ?? null,
    [sessions, photoRowUid],
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // Only a room past one page needs this; a shorter list is searchable as is.
  const [needle, setNeedle] = useState("");
  const wanted = needle.trim().toLowerCase();
  const [filter, setFilter] = useState<Filter | null>(null);
  const found = useMemo(
    () =>
      wanted || filter
        ? sessions.filter(
            (row) =>
              (!filter || FILTERS[filter].test(row)) &&
              `${row.display_name} ${row.login_id}`
                .toLowerCase()
                .includes(wanted),
          )
        : sessions,
    [sessions, wanted, filter],
  );
  const paged = usePagedRows(found, `${filter ?? ""} ${wanted}`);
  const filterCounts = useMemo(
    () =>
      Object.fromEntries(
        FILTER_KEYS.map((key) => [
          key,
          sessions.filter(FILTERS[key].test).length,
        ]),
      ) as Record<Filter, number>,
    [sessions],
  );

  // Today's server leaves the field out; one that has it sends null for "none".
  const remoteUnknown =
    sessions.length > 0 &&
    sessions.every((row) => row.open_now === undefined);

  const reports = useRef(readiness);
  reports.current = readiness;
  const read = useCallback(
    async (signal: AbortSignal) => {
      const base = `/api/org/contests/${contestUid}/invigilation`;
      // Render each list as it arrives; a failed read keeps the last good one.
      async function view<K extends keyof EntryGate>(
        name: K,
        most: number,
        known?: EntryGate[K]["rows"],
      ): Promise<boolean> {
        type Row = EntryGate[K]["rows"][number];
        const update = (list: Partial<GateList<Row>>) =>
          setGate((prior) => ({
            ...prior,
            [name]: { ...prior[name], ...list },
          }));
        try {
          const list = await readWholeList<Row>(
            async (offset) => {
              const response = await fetch(
                `${base}?view=${name}&limit=${ROWS_AT_ONCE}${offset ? `&offset=${offset}` : ""}`,
                { cache: "no-store", signal },
              );
              const rows = await json<Row[]>(response, signal);
              if (!Array.isArray(rows)) throw new Error("Invalid list.");
              return { rows, total: totalCount(response) };
            },
            { what: WHAT[name], most, known },
          );
          if (signal.aborted) return false;
          update({ ...list, loaded: true, failed: false });
          return true;
        } catch {
          if (!signal.aborted) update({ failed: true });
          return false;
        }
      }
      const results = await Promise.all([
        // Reports are only ever added, so a poll reads the new ones.
        view("readiness", ROWS_AT_ONCE, reports.current),
        view("overrides", WAIVERS_AT_ONCE),
      ]);
      if (signal.aborted) return;
      const complete = results.every(Boolean);
      if (complete) setError("");
      return complete;
    },
    [contestUid],
  );
  const { load, refreshAfterWrite } = useOrgReadTask(read);
  useEffect(() => {
    if (!notificationsEnabled || !active) return;
    return startOrgPolling(load, POLL_MS);
  }, [load, notificationsEnabled, active]);
  // An empty list only means "nobody" once the feed has actually answered.
  const emptyText = (nobody: string) =>
    !notificationsEnabled
      ? "Not shown for your role. Ask an admin for contest staff access."
      : notifications.loading
        ? "Loading…"
        : notifications.errors.length > 0
          ? "Couldn’t load this yet; retrying automatically."
          : nobody;

  async function act(key: string, url: string, body?: unknown) {
    setBusy(key);
    setError("");
    try {
      await json(
        await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      await refreshAfterWrite();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work.");
    } finally {
      setBusy(null);
    }
  }

  // Inbox rows carry login IDs; only a matching session proves the person's UID.
  const renderPerson = (displayName: string, loginId: string) => {
    const person = sessions.find((row) => row.login_id === loginId)?.user_uid;
    return person ? (
      <button
        type="button"
        onClick={() => setOpenParticipant(person)}
        className="break-words text-left font-medium text-slate-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {displayName || "Unknown"}
      </button>
    ) : (
      displayName || "Unknown"
    );
  };
  const base = `/api/org/contests/${contestUid}/invigilation`;
  const liveOverrides = useMemo(
    () => overrides.filter((o) => !o.revoked),
    [overrides],
  );

  const inSetup = useMemo(
    () => stoppedInSetup(sessions, { readiness: gate.readiness }),
    [sessions, gate.readiness],
  );
  /** For a candidate stopped in setup, whose app has not sent a report yet. */
  const setupWaiver = (row: SessionRow) =>
    row.device_fingerprint &&
    inSetup.has(row.uid) && (
      <GrantWaiver
        checks={SETUP_CHECKS}
        device={row.device_fingerprint}
        busy={busy === row.uid}
        onGrant={(checkKind, reason) =>
          act(row.uid, `${base}?action=grant-override`, {
            device_fingerprint: row.device_fingerprint,
            check_kind: checkKind,
            reason,
            minutes: 120,
          })
        }
      />
    );

  return (
    <div className="space-y-5 pb-20">
      <ParticipantModal
        handle={openParticipant}
        onClose={() => setOpenParticipant(null)}
        contest={{ uid: contestUid, live: notificationsEnabled }}
      />
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notificationsEnabled && notifications.errors.length > 0 && (
        <p
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Live updates are failing, so these lists may be out of date
          {notifications.updatedAt !== null &&
            ` (last update ${new Date(notifications.updatedAt).toLocaleTimeString()})`}
          . Retrying automatically.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => void notifications.refresh()}
          >
            Retry now
          </button>
        </p>
      )}

      {/* Everything waiting on staff, above the room: someone is locked out or asking. */}
      <IssuesInbox
        contestUid={contestUid}
        enabled={notificationsEnabled}
        active={active}
        gate={gate}
        renderPerson={renderPerson}
        renderEntryAction={(row) =>
          row.failed_checks.length > 0 && (
            <GrantWaiver
              checks={row.failed_checks}
              device={row.device_fingerprint}
              busy={busy === row.uid}
              onGrant={(checkKind, reason) =>
                act(row.uid, `${base}?action=grant-override`, {
                  device_fingerprint: row.device_fingerprint,
                  check_kind: checkKind,
                  reason,
                  minutes: 120,
                })
              }
            />
          )
        }
      />

      {/* The room. Nothing else says who is actually sitting this contest, so
          a session going quiet used to be invisible until the candidate found
          somebody to tell — and the reaper marked rows nobody could see. */}
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h3 className="mb-2 flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
          <Users className="h-4 w-4" />
          Live sessions
          {filterCounts.quiet > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
              {filterCounts.quiet} quiet
            </span>
          )}
        </h3>
        <p className="mb-4 max-w-4xl text-sm leading-relaxed text-slate-500">
          The longest silent sessions appear first. Quiet means no check-in
          yet, or no contact for at least 2 minutes while active or pending:
          check with the candidate. Records are entries the exam app wrote.
          The number depends on the computer and the app version and says
          nothing by itself; a person&apos;s profile shows what is worth
          reading.
          {remoteUnknown &&
            " This server does not send a connected remote desktop to this list; what the app recorded about one is on the person's profile."}
          {notifications.sessionsCut &&
            ` ${notifications.sessionsCut}, longest silent first. Find anyone else in Participants.`}
        </p>

        {(sessions.length > ROWS_PER_PAGE || wanted) && (
          <label className="mb-2 block max-w-sm text-xs text-slate-600">
            Find a session by name or handle
            <input
              type="search"
              value={needle}
              onChange={(event) => setNeedle(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
            />
          </label>
        )}
        {sessions.length > 0 && (
          <div
            role="group"
            aria-label="Show sessions"
            className="mb-3 flex flex-wrap gap-1"
          >
            {(
              [
                null,
                // Shown only while there is one: a zero would claim that the
                // server watches for it, and not every server does.
                ...FILTER_KEYS.filter(
                  (key) =>
                    key !== "remote" ||
                    filterCounts.remote > 0 ||
                    filter === "remote",
                ),
              ] as const
            ).map((key) => (
              <button
                key={key ?? "all"}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={`min-h-11 rounded-lg px-3 text-xs font-medium xl:min-h-8 ${filter === key ? "bg-slate-900 text-white" : "border border-slate-300 text-slate-700 hover:border-slate-900"}`}
              >
                {key ? FILTERS[key].label : "All"}{" "}
                <span className="tabular-nums">
                  {(key ? filterCounts[key] : sessions.length).toLocaleString(
                    "en",
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
        {(wanted || filter) && sessions.length > 0 && found.length === 0 && (
          <p role="status" className="mb-2 text-sm text-slate-600">
            No listed session matches that.
          </p>
        )}
        <RowPager paged={paged} label="Sessions" />

        {/* Below xl each candidate is a card: the same fields and the same
            quiet highlight, without a 780px table to scroll sideways. */}
        {!desktop && sessions.length > 0 && (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white xl:hidden">
            {paged.shown.map((row) => {
              const running = isRunning(row);
              const silent = isQuiet(row);
              const late = startsAt ? minutesLate(startsAt, row.started_at) : 0;
              return (
                <li
                  key={row.uid}
                  className={`flex items-start gap-3 px-4 py-3 ${silent ? "bg-amber-50/60" : ""}`}
                >
                  <IdentityThumb
                    contestUid={contestUid}
                    row={row}
                    onOpen={() => setPhotoRowUid(row.uid)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-sm">
                        {row.user_uid ? (
                          <button
                            type="button"
                            onClick={() => setOpenParticipant(row.user_uid)}
                            className="break-words text-left font-medium text-slate-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                          >
                            {row.display_name || "Unknown"}
                          </button>
                        ) : (
                          <span className="font-medium text-slate-900">
                            {row.display_name || "Unknown"}
                          </span>
                        )}
                        <span className="block break-all font-mono text-xs text-slate-400">
                          {row.login_id}
                        </span>
                      </p>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {row.status}
                      </span>
                      {row.resume_pending && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 font-medium text-red-800">
                          waiting on you
                        </span>
                      )}
                      <RemoteNow row={row} />
                      {running && (
                        <span
                          className={
                            silent
                              ? "font-medium text-amber-800"
                              : "text-slate-500"
                          }
                        >
                          Last contact: {idleLabel(row.idle_seconds)}
                        </span>
                      )}
                      {row.resume_count > 0 && (
                        <span className="text-slate-500">
                          reopened {row.resume_count}×
                        </span>
                      )}
                      {late > 0 && (
                        <span className="text-slate-500">
                          started {late} min late
                        </span>
                      )}
                      {row.violation_count > 0 && (
                        <span className="text-slate-500">
                          {entriesLabel(row.violation_count)}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 empty:hidden">{setupWaiver(row)}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {sessions.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-sm text-slate-500">
            {emptyText("Nobody has started this contest yet.")}
          </p>
        ) : desktop ? (
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white xl:block">
            <table
              aria-label="Live contest sessions"
              className="w-full min-w-[780px] table-fixed text-sm"
            >
              <colgroup>
                <col className="w-16" />
                <col />
                <col className="w-40" />
                <col className="w-40" />
                <col className="w-32" />
              </colgroup>
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    <span className="sr-only">Photo</span>
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Candidate
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    State
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Last contact
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Records
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.shown.map((row) => {
                  const running = isRunning(row);
                  const silent = isQuiet(row);
                  const late = startsAt
                    ? minutesLate(startsAt, row.started_at)
                    : 0;
                  return (
                    <tr
                      key={row.uid}
                      className={silent ? "bg-amber-50/60" : undefined}
                    >
                      <td className="py-2 pl-4 pr-0">
                        <IdentityThumb
                          contestUid={contestUid}
                          row={row}
                          onOpen={() => setPhotoRowUid(row.uid)}
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-start gap-3">
                          <div className="min-w-0 flex-1">
                            {row.user_uid ? (
                              <button
                                type="button"
                                onClick={() => setOpenParticipant(row.user_uid)}
                                className="break-words text-left font-medium text-slate-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                              >
                                {row.display_name || "Unknown"}
                              </button>
                            ) : (
                              <span className="font-medium text-slate-900">
                                {row.display_name || "Unknown"}
                              </span>
                            )}{" "}
                            <span className="mt-1 block break-all font-mono text-xs text-slate-500">
                              {row.login_id}
                            </span>
                            {late > 0 && (
                              <span className="block text-xs text-slate-500">
                                started {late} min late
                              </span>
                            )}
                          </div>
                          {setupWaiver(row)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {row.status}
                        </span>
                        {row.resume_pending && (
                          <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
                            waiting on you
                          </span>
                        )}
                        <span className="mt-1 block empty:hidden">
                          <RemoteNow row={row} />
                        </span>
                      </td>
                      <td
                        className={`px-4 py-3 tabular-nums ${silent ? "font-medium text-amber-800" : "text-slate-500"}`}
                      >
                        {/* Only meaningful while a session is meant to be
                            live. After the bell, a long silence is just a
                            candidate who finished and closed their laptop. */}
                        {running ? idleLabel(row.idle_seconds) : "—"}
                        {silent && (
                          <span className="mt-1 block text-xs font-normal">
                            No recent contact
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs text-slate-500">
                        {row.violation_count > 0 && (
                          <span className="tabular-nums">
                            {row.violation_count.toLocaleString("en")}{" "}
                            {row.violation_count === 1 ? "entry" : "entries"}
                          </span>
                        )}
                        {row.violation_count === 0 &&
                          row.resume_count === 0 && (
                            <span>{entriesLabel(0)}</span>
                          )}
                        {row.resume_count > 0 && (
                          <span className="block">
                            reopened {row.resume_count}×
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {photoRow && (
        <IdentityDialog
          contestUid={contestUid}
          row={photoRow}
          onClose={() => setPhotoRowUid(null)}
        />
      )}

      {/* Devices that failed their own readiness check. */}
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h3 className="mb-2 flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
          <MonitorCheck className="h-4 w-4" />
          Entry-gate reports
        </h3>
        <p className="mb-4 max-w-4xl text-sm leading-relaxed text-slate-500">
          What each device reported about itself before entry. The exam app
          enforces these checks on the computer; this list only records them.
          &quot;Could not check&quot; is about the computer, not the candidate.
          Waive a check to let a candidate through when a detector misfires.
        </p>
        {notificationsEnabled && readiness.length > 0 && (
          <GateDoubts gate={{ ...UNREAD_GATE, readiness: gate.readiness }} />
        )}
        <RowPager paged={pagedReports} label="Entry-gate reports" />

        {!desktop && readiness.length > 0 && (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white xl:hidden">
            {pagedReports.shown.map((row) => (
              <li key={row.uid} className="space-y-2 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 break-words text-sm font-medium text-slate-900">
                    {row.display_name || "Unknown"}
                  </p>
                </div>
                <p className="break-all text-xs">
                  <span className="font-mono text-slate-600">
                    {row.device_fingerprint.slice(0, 20)}
                  </span>
                  <span className="ml-2 text-slate-500">
                    {device(row)}
                  </span>
                </p>
                <GateResult row={row} />
                {!row.passed && row.failed_checks.length > 0 && (
                  <GrantWaiver
                    checks={row.failed_checks}
                    device={row.device_fingerprint}
                    busy={busy === row.uid}
                    onGrant={(checkKind, reason) =>
                      act(row.uid, `${base}?action=grant-override`, {
                        device_fingerprint: row.device_fingerprint,
                        check_kind: checkKind,
                        reason,
                        minutes: 120,
                      })
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        {readiness.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-5 text-sm text-slate-500">
            {!notificationsEnabled
              ? emptyText("")
              : gate.readiness.loaded
                ? "No devices have reported yet."
                : gate.readiness.failed
                  ? "Couldn’t load this yet; retrying automatically."
                  : "Loading…"}
          </p>
        ) : desktop ? (
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white xl:block">
            <table
              aria-label="Entry-gate device reports"
              className="w-full min-w-[720px] text-sm"
            >
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    Candidate
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Device
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Result
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Waive a check
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedReports.shown.map((row) => (
                  <tr key={row.uid}>
                    <td className="px-4 py-2.5 text-slate-700">
                      {row.display_name || "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        title={row.device_fingerprint}
                        className="break-all font-mono text-xs text-slate-600"
                      >
                        {row.device_fingerprint.slice(0, 20)}
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        {device(row)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <GateResult row={row} />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {!row.passed && row.failed_checks.length > 0 && (
                        <GrantWaiver
                          checks={row.failed_checks}
                          device={row.device_fingerprint}
                          busy={busy === row.uid}
                          onGrant={(checkKind, reason) =>
                            act(row.uid, `${base}?action=grant-override`, {
                              device_fingerprint: row.device_fingerprint,
                              check_kind: checkKind,
                              reason,
                              minutes: 120,
                            })
                          }
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {/* Waivers currently in force. */}
      {overrides.length > 0 && (
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h3 className="mb-3 flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
            <ShieldOff className="h-4 w-4" />
            Waivers
            {liveOverrides.length > 0 && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                {liveOverrides.length} active
              </span>
            )}
          </h3>
          {!desktop && (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white xl:hidden">
              {overrides.map((grant) => (
                <li
                  key={grant.uid}
                  className={`flex items-center justify-between gap-3 px-4 py-3 ${grant.revoked ? "opacity-50" : ""}`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">
                      {gateCheckLabel(grant.check_kind)}
                    </p>
                    <p className="break-all font-mono text-xs text-slate-600">
                      {grant.device_fingerprint.slice(0, 20)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {grant.revoked
                        ? "Revoked"
                        : `Expires ${new Date(grant.expires_at).toLocaleTimeString()}`}
                    </p>
                  </div>
                  {!grant.revoked && (
                    <button
                      type="button"
                      onClick={() =>
                        act(
                          grant.uid,
                          `${base}?action=revoke-override&uid=${grant.uid}`,
                        )
                      }
                      disabled={busy === grant.uid}
                      className="flex-shrink-0 rounded-lg border border-red-200 px-3 py-2.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
                    >
                      Revoke
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {desktop && (
            <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white xl:block">
              <table
                aria-label="Device check waivers"
                className="w-full min-w-[640px] text-sm"
              >
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">
                      Check
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Device
                    </th>
                    <th scope="col" className="px-4 py-2.5">
                      Expires
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overrides.map((grant) => (
                    <tr
                      key={grant.uid}
                      className={grant.revoked ? "opacity-50" : undefined}
                    >
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {gateCheckLabel(grant.check_kind)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                        {grant.device_fingerprint.slice(0, 20)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500">
                        {grant.revoked
                          ? "—"
                          : new Date(grant.expires_at).toLocaleTimeString()}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {!grant.revoked && (
                          <button
                            type="button"
                            onClick={() =>
                              act(
                                grant.uid,
                                `${base}?action=revoke-override&uid=${grant.uid}`,
                              )
                            }
                            disabled={busy === grant.uid}
                            className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/** Waiving a check is a judgement an invigilator makes in person, so the
 * reason is asked for rather than optional-and-forgotten. */
function GrantWaiver({
  checks,
  device,
  busy,
  onGrant,
}: {
  checks: string[];
  device: string;
  busy: boolean;
  onGrant: (checkKind: string, reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [checkKind, setCheckKind] = useState(checks[0] ?? "");
  const [reason, setReason] = useState("");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 xl:min-h-0 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs text-slate-700 hover:border-slate-900 xl:w-auto xl:py-1.5"
      >
        Waive…
      </button>
    );
  }

  return (
    <div className="ml-auto space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-left xl:max-w-xs">
      <select
        aria-label="Check to waive"
        value={checkKind}
        onChange={(e) => setCheckKind(e.target.value)}
        className="min-h-11 xl:min-h-0 w-full rounded border border-slate-300 px-2 py-2 text-base xl:py-1 xl:text-xs"
      >
        {checks.map((check) => (
          <option key={check} value={check}>
            {gateCheckLabel(check)}
          </option>
        ))}
      </select>
      <input
        aria-label="Reason for waiver"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Why — e.g. verified in person"
        className="min-h-11 xl:min-h-0 w-full rounded border border-slate-300 px-2 py-2 text-base xl:py-1 xl:text-xs"
      />
      <p className="text-[11px] text-slate-500">
        Valid 2 hours, for {device.slice(0, 12)}… only.
      </p>
      <div className="flex gap-2 xl:gap-1">
        <button
          type="button"
          onClick={() => {
            onGrant(checkKind, reason);
            setOpen(false);
            setReason("");
          }}
          disabled={busy || !reason.trim()}
          title={reason.trim() ? undefined : "Give a reason"}
          className="min-h-11 xl:min-h-0 flex-1 rounded bg-slate-900 px-2.5 py-2 text-xs font-medium text-white disabled:opacity-40 xl:flex-none xl:py-1"
        >
          Grant
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-11 xl:min-h-0 flex-1 rounded px-2 py-2 text-xs text-slate-500 xl:flex-none xl:py-1"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
