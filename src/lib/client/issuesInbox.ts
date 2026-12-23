import { loadSupportInbox, type SupportSummary } from "./support.ts";
import type { Incident, NotificationRaw, SessionRow } from "./orgNotifications.ts";
import {
  appReportText,
  gateCheckLabel,
  isAppReport,
  programNames,
} from "../invigilation-words.ts";

export type ReadinessRow = {
  uid: string;
  device_fingerprint: string;
  os_name: string;
  app_version: string;
  passed: boolean;
  failed_checks: string[];
  /** Checks this computer cannot run. Missing from older stored rows. */
  unsupported_checks?: string[];
  /** The app's sentence per failed check. Only from an API that sends it. */
  failed_details?: Record<string, string>;
  display_name: string;
  created_at: string;
};

export type Override = {
  uid: string;
  device_fingerprint: string;
  check_kind: string;
  reason: string;
  expires_at: string;
  revoked: boolean;
  granted_by: string;
};

/**
 * Most urgent first: locked out of a running exam, then asking for help, then
 * blocked at the gate, then support. What the app reports by itself comes
 * after every person who waits for an answer.
 */
export const INBOX_KINDS = [
  "resume",
  "incident",
  "entry",
  "ticket",
  "program",
] as const;
export type InboxKind = (typeof INBOX_KINDS)[number];

export type InboxItem = {
  id: string;
  kind: InboxKind;
  uid: string;
  person: string;
  loginId: string;
  detail: string;
  meta: string;
  at: string;
  open: boolean;
  status: string;
  /** The exam is shown through a remote desktop. Staff cannot close it: it goes when the app reports the end. */
  remote?: true;
};

/** The remote desktop of a running session, from an API that sends it. */
export const remoteNow = (row: SessionRow) =>
  row.status === "active" || row.status === "pending"
    ? row.open_now?.find((thing) => thing.kind === "remote_session_started")
    : undefined;

/**
 * The app's sentence for a failed check. The name of the check comes from the
 * candidate's computer, so it may be any word, also one every object has.
 */
export function failedDetail(row: ReadinessRow, check: string): string {
  const details = row.failed_details;
  if (!details || !Object.hasOwn(details, check)) return "";
  const text: unknown = details[check];
  return typeof text === "string" ? text : "";
}

/** The live status strip's numbers. The inbox counts with this too, so the two never disagree. */
export function countWaitingOnStaff(raw: NotificationRaw) {
  return {
    waiting: raw.resumes.filter((r) => r.status === "pending").length,
    /** People who wrote. A microphone click is not a request for help. */
    openHelp: raw.incidents.filter(
      (i) => i.status !== "resolved" && !isAppReport(i.category),
    ).length,
    /** People with a program from the list still open: a reason to go and look. */
    programs: readAppReports(raw).programs.length,
  };
}

/** An API without `from_app` sends this many rows and drops the oldest. */
const INCIDENT_LIMIT = 200;

/**
 * Whether an older request for help can be missing. The app's own reports
 * share the list, so 200 microphone clicks push out the person who has waited
 * longest. An API that sends `from_app` always sends every open request.
 */
export const helpMayBeMissing = (raw: NotificationRaw) =>
  raw.incidents.length >= INCIDENT_LIMIT &&
  raw.incidents.every((i) => i.from_app === undefined) &&
  raw.incidents.some((i) => isAppReport(i.category));

const time = (value: string) => {
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : 0;
};

/**
 * What the app filed by itself: programs that are still open, as far as it
 * reported, and everything else. A program is open when the newest report on
 * programs of that person says so, unless their exam is known to be over. The
 * session list can be missing or cut, so an unknown person counts as open.
 */
export function readAppReports(raw: NotificationRaw) {
  const newest = new Map<string, Incident>();
  for (const i of raw.incidents) {
    if (!i.login_id || !/^blocked_app_/.test(i.category)) continue;
    const prior = newest.get(i.login_id);
    if (!prior || time(i.created_at) > time(prior.created_at))
      newest.set(i.login_id, i);
  }
  const reported = [...newest.values()].filter(
    (i) => i.category === "blocked_app_started" && i.status !== "resolved",
  );
  const over = new Map<string, boolean>();
  if (reported.length > 0)
    for (const s of raw.sessions)
      over.set(
        s.login_id,
        s.status !== "active" &&
          s.status !== "pending" &&
          over.get(s.login_id) !== false,
      );
  const programs = reported.filter((i) => over.get(i.login_id) !== true);
  const shown = new Set(programs);
  return {
    programs,
    others: raw.incidents.filter(
      (i) => isAppReport(i.category) && !shown.has(i),
    ),
  };
}

/**
 * The open programs by the id their notification has, each with one key per
 * program and person. The app files its whole list again after every change, so
 * only a new key is news.
 */
export const programCalls = (raw: NotificationRaw) =>
  new Map(
    readAppReports(raw).programs.map((i) => {
      const names = programNames(i.message);
      return [
        `incident:${i.uid}`,
        (names.length > 0 ? names : [""]).map((name) => `${i.login_id}\n${name}`),
      ] as const;
    }),
  );

export type AppReportGroup = {
  id: string;
  person: string;
  loginId: string;
  text: string;
  count: number;
  latest: string;
};

/** The same report of the same person is one line with a count, newest first. */
export function groupAppReports(rows: Incident[]): AppReportGroup[] {
  const groups = new Map<string, AppReportGroup>();
  for (const row of rows) {
    const text = appReportText(row.category, row.message);
    const id = `${row.login_id || row.display_name}\n${text}`;
    const group = groups.get(id);
    if (!group)
      groups.set(id, {
        id,
        person: row.display_name || row.login_id || "Unknown",
        loginId: row.login_id,
        text,
        count: 1,
        latest: row.created_at,
      });
    else {
      group.count++;
      if (time(row.created_at) > time(group.latest))
        group.latest = row.created_at;
    }
  }
  return [...groups.values()].sort(
    (a, b) => time(b.latest) - time(a.latest) || a.id.localeCompare(b.id),
  );
}

/** One prioritised list: open before resolved; open by kind then longest waiting; resolved newest first. */
export function mergeIssues(input: {
  raw: NotificationRaw;
  readiness: ReadinessRow[];
  overrides: Override[];
  tickets: SupportSummary[];
  now: number;
}): InboxItem[] {
  const items: InboxItem[] = [];
  for (const r of input.raw.resumes)
    items.push({
      id: `resume:${r.uid}`,
      kind: "resume",
      uid: r.uid,
      person: r.display_name || r.login_id || "Unknown",
      loginId: r.login_id,
      detail: r.reason || "No reason given.",
      meta: r.resume_count > 0 ? `reopened ${r.resume_count}× already` : "",
      at: r.created_at,
      open: r.status === "pending",
      status: r.status,
    });
  for (const i of readAppReports(input.raw).programs)
    items.push({
      id: `incident:${i.uid}`,
      kind: "program",
      uid: i.uid,
      person: i.display_name || i.login_id,
      loginId: i.login_id,
      detail: `${programNames(i.message).join(", ") || "A program from the list"} was open when the app last reported. No end was reported.`,
      meta: "",
      at: i.created_at,
      open: true,
      status: i.status,
    });
  for (const row of input.raw.sessions) {
    const remote = remoteNow(row);
    // After a restart nobody knows. That stays a note in the live table.
    if (!remote?.still_open) continue;
    items.push({
      id: `remote:${row.uid}`,
      kind: "program",
      uid: row.uid,
      person: row.display_name || row.login_id || "Unknown",
      loginId: row.login_id,
      detail:
        "The exam is being shown through a remote desktop. Somebody else may be able to see or control it. No end was reported.",
      meta: "",
      at: remote.started_at,
      open: true,
      status: "open",
      remote: true,
    });
  }
  for (const i of input.raw.incidents.filter((i) => !isAppReport(i.category)))
    items.push({
      id: `incident:${i.uid}`,
      kind: "incident",
      uid: i.uid,
      person: i.display_name || i.login_id || "Unknown",
      loginId: i.login_id,
      detail: i.message || i.category,
      meta: [i.category?.replaceAll("_", " "), i.contact]
        .filter(Boolean)
        .join(" · "),
      at: i.created_at,
      open: i.status !== "resolved",
      status: i.status,
    });
  // A device reports on every launch; only its latest report says whether it is still blocked.
  const latest = new Map<string, ReadinessRow>();
  for (const row of input.readiness) {
    const prior = latest.get(row.device_fingerprint);
    if (!prior || time(row.created_at) >= time(prior.created_at))
      latest.set(row.device_fingerprint, row);
  }
  for (const row of latest.values()) {
    if (row.passed) continue;
    const waived = new Set(
      input.overrides
        .filter(
          (o) =>
            !o.revoked &&
            o.device_fingerprint === row.device_fingerprint &&
            time(o.expires_at) > input.now,
        )
        .map((o) => o.check_kind),
    );
    const unwaived = row.failed_checks.filter((check) => !waived.has(check));
    const open = row.failed_checks.length === 0 || unwaived.length > 0;
    const failed = open ? unwaived : row.failed_checks;
    items.push({
      id: `entry:${row.uid}`,
      kind: "entry",
      uid: row.uid,
      person: row.display_name || "Unknown",
      loginId: "",
      detail: [
        `Failed: ${failed.map(gateCheckLabel).join(", ") || "the device check"}`,
        ...failed.map((check) => failedDetail(row, check)),
      ]
        .filter(Boolean)
        .join(". "),
      meta: row.os_name,
      at: row.created_at,
      open,
      status: open ? "blocked" : "waived",
    });
  }
  for (const t of input.tickets) {
    items.push({
      id: `ticket:${t.uid}`,
      kind: "ticket",
      uid: t.uid,
      person: t.name || t.email || "Unknown",
      loginId: "",
      detail: t.category.toLowerCase().replaceAll("_", " "),
      meta: [t.email, t.phone].filter(Boolean).join(" · "),
      at: t.updated_at,
      open: t.status === "open",
      status: t.status,
    });
  }
  return items.sort(
    (a, b) =>
      Number(b.open) - Number(a.open) ||
      (a.open
        ? INBOX_KINDS.indexOf(a.kind) - INBOX_KINDS.indexOf(b.kind) ||
          Number(b.remote ?? false) - Number(a.remote ?? false) ||
          time(a.at) - time(b.at)
        : time(b.at) - time(a.at)) ||
      a.id.localeCompare(b.id),
  );
}

export async function loadContestTickets(
  contestUid: string,
  status: "open" | "resolved",
  signal?: AbortSignal,
) {
  const scope = contestUid.toLowerCase();
  const tickets: SupportSummary[] = [];
  let cursor: string | undefined;
  const seen = new Set<string>();
  const cursors = new Set<string>();
  for (;;) {
    const { items, has_more, next_cursor } = await loadSupportInbox(
      status,
      cursor,
      signal,
      scope,
    );
    if (
      (has_more && items.length === 0) ||
      items.some((item) => item.contest_uid !== scope || seen.has(item.uid)) ||
      (has_more && cursors.has(next_cursor!))
    )
      throw new Error(
        "The contest support inbox response was incomplete. Refresh to retry.",
      );
    items.forEach((item) => seen.add(item.uid));
    tickets.push(...items);
    if (!has_more) return tickets;
    cursor = next_cursor!;
    cursors.add(cursor);
  }
}
