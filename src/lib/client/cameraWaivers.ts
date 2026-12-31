import { failedDetail, type Override, type ReadinessRow } from "./issuesInbox.ts";
import type { SessionRow } from "./orgNotifications.ts";
import type { Check } from "./sendEach.ts";
import type { WholeList } from "./wholeList.ts";

const MINUTE = 60_000;
/** The longest waiver the API gives. */
const MOST_MINUTES = 720;
/** Room for a last hand-in and for a contest that ends a little later. */
const AFTER_THE_END = 15;
const CAMERA = "camera";

export type WaiverLength = "contest-end" | "two-hours";

/** `endsAt` is left out for a practice contest: its end means nothing. */
export function lengthsFor(
  endsAt: string | undefined,
  now: number,
): WaiverLength[] {
  return Date.parse(endsAt ?? "") > now
    ? ["contest-end", "two-hours"]
    : ["two-hours"];
}

/** Without a camera a student needs the waiver until the end, also to come back in. */
export const usualLength = (check: string): WaiverLength =>
  check === CAMERA ? "contest-end" : "two-hours";

/** The minutes that the API is asked for. It counts them from the request. */
export function minutesFor(
  length: WaiverLength,
  endsAt: string | Date | undefined,
  now: number,
): number {
  const end = new Date(endsAt ?? NaN).getTime();
  if (length === "two-hours" || Number.isNaN(end)) return 120;
  const left = Math.ceil((end - now) / MINUTE + AFTER_THE_END);
  return Math.min(MOST_MINUTES, Math.max(1, left));
}

/** When it stops, and whether the contest still runs then. */
export function holdsAt(
  length: WaiverLength,
  endsAt: string | undefined,
  now: number,
): { until: number; tooShort: boolean } {
  const until = now + minutesFor(length, endsAt, now) * MINUTE;
  return {
    until,
    tooShort: length === "contest-end" && Date.parse(endsAt ?? "") > until,
  };
}

/** "14:15", with the day in front when that is not today. */
export function whenLabel(at: number, now: number): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (date.toDateString() === new Date(now).toDateString()) return time;
  return `${date.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
}

/** How far the server's clock is ahead, from the `Date` header of an answer. */
export function serverAhead(date: string | null, now: number): number | null {
  const server = Date.parse(date ?? "");
  return Number.isNaN(server) ? null : server - now;
}

/** The API stores the fingerprint of a waiver without spaces around it. */
export const sameDevice = (fingerprint: string | undefined) =>
  (fingerprint ?? "").trim();

/** The two forms every version of the app makes: a random UUID, and its stand-in. */
const COMPUTER =
  /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|device-\d+-[0-9a-z]*)$/i;

/** Whether this names one computer. Nothing else can be given a waiver. */
export const isOneComputer = (fingerprint: string | undefined) =>
  COMPUTER.test(sameDevice(fingerprint));

export const COMPUTER_NOT_KNOWN =
  "It is not known which computer this is. Ask for this student's computer in the room.";

/** What the API is sent for a waiver. Null when it would not be for one computer. */
export function waiverBody(
  fingerprint: string | undefined,
  checkKind: string,
  reason: string,
  minutes: number,
) {
  if (!isOneComputer(fingerprint)) return null;
  return {
    device_fingerprint: sameDevice(fingerprint),
    check_kind: checkKind,
    reason,
    minutes,
  };
}

const holds = (grant: Override, now: number) =>
  !grant.revoked && Date.parse(grant.expires_at) > now;

/** The computers that need no camera now. */
export function camerasWaived(grants: Override[], now: number): Set<string> {
  return new Set(
    grants
      .filter((grant) => grant.check_kind === CAMERA && holds(grant, now))
      .map((grant) => sameDevice(grant.device_fingerprint)),
  );
}

/** What the app said about the camera of a computer. "trouble": there is one,
 *  and it is not allowed, in use, or does not answer. "broken": it does not
 *  work, and the API does not send why. */
export type CameraReport = "missing" | "trouble" | "broken" | "unreported";

export type WaitingComputer = {
  device: string;
  /** Everybody in setup on it. */
  name: string;
  login: string;
  /** Without spaces around them. Empty when no college is known. */
  colleges: string[];
  camera: CameraReport;
};

export type Waiting = {
  waiting: WaitingComputer[];
  /** Through every check, and waiting for the start. */
  ready: number;
  /** The app sent no fingerprint, so there is nothing to give a waiver for. */
  noDevice: number;
  /** Whoever is in setup on a computer that `isOneComputer` does not take. */
  notKnown: string[];
  permitted: number;
  /** In setup on a computer that somebody writes the exam on. */
  inUse: number;
};

type CollegeOf = (userUid: string) => string | undefined;

function people(rows: SessionRow[], collegeOf: CollegeOf) {
  const sorted = [...rows].sort((a, b) =>
    a.display_name.localeCompare(b.display_name),
  );
  const colleges = sorted.map((row) =>
    (row.user_uid ? (collegeOf(row.user_uid) ?? "") : "").trim(),
  );
  return {
    name: sorted.map((row) => row.display_name || "Unknown").join(", "),
    login: sorted
      .map((row) => row.login_id)
      .filter(Boolean)
      .join(", "),
    colleges: [...new Set(colleges.filter(Boolean))],
  };
}

function cameraReport(report: ReadinessRow | undefined): CameraReport {
  if (!report || report.passed || !report.failed_checks.includes(CAMERA))
    return "unreported";
  const why = failedDetail(report, CAMERA);
  if (why.includes("(missing)")) return "missing";
  return /\((denied|busy|timeout|not ready)\)/.test(why) ? "trouble" : "broken";
}

/**
 * The computers a camera waiver can be given for now, each once: somebody is
 * in setup there, nobody writes the exam on it, and it has no waiver.
 *
 * "Active" does not mean "in the exam": whoever begins setup after the start is
 * active at once. An entry photo or a passed report does. Before the start the
 * latest report decides, because setup can be done twice.
 */
export function waitingComputers({
  sessions,
  reports,
  grants,
  now,
  collegeOf = () => undefined,
}: {
  sessions: SessionRow[];
  reports: ReadinessRow[];
  grants: Override[];
  now: number;
  collegeOf?: CollegeOf;
}): Waiting {
  const person = (row: { device_fingerprint?: string; display_name: string }) =>
    `${sameDevice(row.device_fingerprint)}\n${row.display_name}`;
  const everPassed = new Set<string>();
  const latestOf = new Map<string, ReadinessRow>();
  const latestOn = new Map<string, ReadinessRow>();
  for (const report of reports) {
    if (report.passed) everPassed.add(person(report));
    for (const [latest, key] of [
      [latestOf, person(report)],
      [latestOn, sameDevice(report.device_fingerprint)],
    ] as const) {
      const known = latest.get(key);
      if (!known || Date.parse(report.created_at) > Date.parse(known.created_at))
        latest.set(key, report);
    }
  }

  const found: Waiting = {
    waiting: [],
    ready: 0,
    noDevice: 0,
    notKnown: [],
    permitted: 0,
    inUse: 0,
  };
  const writing = new Set<string>();
  const inSetup = new Map<string, SessionRow[]>();
  for (const row of sessions) {
    const device = sameDevice(row.device_fingerprint);
    if (row.status === "active") {
      if (row.has_entry_photo || everPassed.has(person(row))) {
        if (device) writing.add(device);
        continue;
      }
    } else if (row.status !== "pending") continue;
    else if (latestOf.get(person(row))?.passed) {
      found.ready++;
      continue;
    }
    if (!device) found.noDevice++;
    else if (!isOneComputer(device))
      found.notKnown.push(row.display_name || row.login_id || "Unknown");
    else inSetup.set(device, [...(inSetup.get(device) ?? []), row]);
  }

  const done = camerasWaived(grants, now);
  for (const [device, rows] of inSetup) {
    if (done.has(device)) found.permitted += rows.length;
    else if (writing.has(device)) found.inUse += rows.length;
    else
      found.waiting.push({
        device,
        ...people(rows, collegeOf),
        camera: cameraReport(latestOn.get(device)),
      });
  }
  found.waiting.sort((a, b) => a.name.localeCompare(b.name));
  return found;
}

/** The key of everybody whose college is not known. */
export const NO_COLLEGE = "";
/** The same college, written with other capitals or spaces. */
const collegeKey = (college: string) =>
  college.trim().replace(/\s+/g, " ").toLowerCase();

export const isFrom = (row: { colleges: string[] }, key: string) =>
  key === NO_COLLEGE
    ? row.colleges.length === 0
    : row.colleges.some((college) => collegeKey(college) === key);

/** The colleges of these rows, the largest first, and last who has none. */
export function collegesOf(rows: { colleges: string[] }[]) {
  const found = new Map<string, { key: string; label: string; count: number }>();
  let without = 0;
  for (const { colleges } of rows) {
    if (colleges.length === 0) without++;
    for (const key of new Set(colleges.map(collegeKey))) {
      const college = found.get(key);
      if (college) college.count++;
      else
        found.set(key, {
          key,
          label: colleges.find((name) => collegeKey(name) === key) ?? key,
          count: 1,
        });
    }
  }
  const options = [...found.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );
  if (without > 0)
    options.push({
      key: NO_COLLEGE,
      label: "No college in the list",
      count: without,
    });
  return options;
}

/** Whom a waiver belongs to. Null when no session is on that computer now. */
export function ownerOf(
  fingerprint: string,
  sessions: SessionRow[],
  collegeOf: CollegeOf,
) {
  const device = sameDevice(fingerprint);
  if (device && !isOneComputer(device))
    return { name: "Not for one known computer", login: "", colleges: [] };
  const rows = sessions.filter(
    (row) => device && sameDevice(row.device_fingerprint) === device,
  );
  return rows.length > 0 ? people(rows, collegeOf) : null;
}

/** The API lists only the newest waivers. What this page gave stays listed. */
export function withOwnGrants(
  listed: Override[],
  own: Override[],
  now: number,
): Override[] {
  const known = new Set(listed.map((grant) => grant.uid));
  const missing = own.filter((grant) => !known.has(grant.uid));
  return missing.length === 0
    ? listed
    : listed.concat(
        missing.map((grant) => ({ ...grant, revoked: !holds(grant, now) })),
      );
}

/**
 * Looks up in the server's list whether a request arrived. The list has only
 * the newest waivers, so "not in it" is an answer only while it still reaches
 * back to before the first request.
 */
export function waiverCheck<T>(
  read: () => Promise<WholeList<Override> | null>,
  inList: (rows: Override[]) => (item: T) => "done" | "open",
): Check<T> {
  let before: Set<string> | null = null;
  return async () => {
    const list = await read();
    if (!list) return null;
    const complete =
      list.cut === "" || list.rows.some((grant) => before?.has(grant.uid));
    before ??= new Set(list.rows.map((grant) => grant.uid));
    const state = inList(list.rows);
    return (item, wasSent) => {
      const known = state(item);
      return known === "open" && wasSent && !complete ? "unknown" : known;
    };
  };
}
