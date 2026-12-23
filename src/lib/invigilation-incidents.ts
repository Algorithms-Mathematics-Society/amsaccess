import { gapMinutes } from "./invigilation-timeline.ts";
import {
  cleanName,
  readCoverage,
  readDetail,
  tailNumber,
  type TailFields,
} from "./invigilation-tail.ts";
import {
  ABOUT_CHECKS,
  CHECK_LABEL,
  isAppReport,
  isCheck,
  KINDS,
  programName,
  programNames,
  REASON,
  topicOf,
  type CheckName,
  type Facts,
  type Level,
  type TopicName,
} from "./invigilation-words.ts";

/**
 * From a list of entries to the few things a person has to read.
 *
 * The app writes one entry per look or per change, so one phone on a desk can
 * be a hundred entries. Here the entries of one occurrence become one episode,
 * and episodes of the same thing close together become one row with its start,
 * end, length and pictures. Nothing is added up into a score, and an entry
 * that cannot be explained is still shown.
 */

export type FlagInput = {
  uid: string;
  kind: string;
  detail: string;
  created_at: string;
  has_image: boolean;
  /** Only from an API that reports them. */
  severity?: string;
  occurred_at?: string | null;
};

export type HelpInput = {
  uid: string;
  category: string;
  message: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
};

export type SittingInput = {
  started_at: string | null;
  ended_at: string | null;
  session_status: string;
  session_uid: string | null;
  flags?: FlagInput[];
  /** Checks that could not run. Only from an API that sends them. */
  checks?: FlagInput[];
  incidents?: HelpInput[];
  photos: { captured_at: string }[];
};

export type IncidentRow = {
  id: string;
  topic: TopicName | "undescribed";
  level: Level;
  title: string;
  unknown: string;
  honest: string;
  todo: string;
  check: CheckName | null;
  /** Why the check could not look, on rows of level "blind". */
  reason: string;
  /** Extra sentence, when there is something to add. */
  extra: string;
  start: number;
  end: number;
  /** Null when no end was reported. */
  seconds: number | null;
  times: number;
  entries: number;
  /** A check that did not work from this moment on, as far as anyone knows. */
  onward: boolean;
  /** False when the time is only when the entry reached the server. */
  ownTime: boolean;
  /** Entries that have a picture, oldest first. */
  pictures: { uid: string; at: number }[];
  /** What the app wrote, cleaned, without repeats. */
  wrote: string[];
};

/** Episodes of the same thing at most this far apart share a row. */
const ROW_GAP_MS = 5 * 60_000;
/** A help request and the entry it repeats arrive at most this far apart. */
const REPEATED_MS = 3 * 60_000;

type Seen = {
  id: string;
  topic: TopicName | "undescribed";
  /** The kind as the app wrote it, for one that has no words yet. */
  kind: string;
  role: "start" | "end";
  at: number;
  ownTime: boolean;
  subject: string;
  episode: string;
  seconds: number | null;
  times: number;
  /** One look of many rather than one occurrence. */
  picture: boolean;
  flagUid: string | null;
  text: string;
  tail: TailFields;
  severity: string;
};

type Episode = {
  topic: Seen["topic"];
  kind: string;
  subject: string;
  episode: string;
  first: Seen;
  start: number;
  last: number;
  closed: boolean;
  seconds: number | null;
  times: number;
  all: Seen[];
};

const EMPTY: TailFields = Object.freeze({});
const ms = (value: unknown) => {
  const at = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? at : null;
};

/**
 * The app's own time, when it can be true: it cannot have happened after it
 * arrived. A computer whose clock is hours ahead falls back to the arrival.
 */
function whenItHappened(flag: FlagInput, tail: TailFields | null) {
  const arrived = ms(flag.created_at) ?? 0;
  const claimed = ms(tail?.at) ?? ms(flag.occurred_at);
  return claimed !== null &&
    claimed <= arrived + 120_000 &&
    claimed >= arrived - 48 * 3_600_000
    ? { at: claimed, ownTime: true }
    : { at: arrived, ownTime: false };
}

const awaySeconds = (text: string) => {
  const match = /\b(?:away|asleep for|after) (\d{1,6})s\b/.exec(text);
  return match ? Number(match[1]) : null;
};
const windowsProgram = (text: string) =>
  /^([\w .+()-]{1,60}\.exe)(?=$|[,\s])/i.exec(text)?.[1] ?? "";

/** One entry, or one per program when an older app put several in one line. */
function readFlag(flag: FlagInput): Seen[] {
  const { text, tail } = readDetail(flag.detail);
  const known = Object.hasOwn(KINDS, flag.kind) ? KINDS[flag.kind] : null;
  const { at, ownTime } = whenItHappened(flag, tail);
  const fields = tail ?? EMPTY;
  const seen: Seen = {
    id: fields.id ? `${fields.run ?? ""}:${fields.id}` : flag.uid,
    topic: known?.topic ?? "undescribed",
    kind: cleanName(flag.kind),
    role: known?.role ?? "start",
    at,
    ownTime,
    subject: cleanName(fields.program),
    episode: fields.episode ?? "",
    seconds: tailNumber(fields.seconds),
    times: tailNumber(fields.times, 10_000) ?? 1,
    picture: flag.has_image === true,
    flagUid: flag.uid,
    text,
    tail: fields,
    severity: typeof flag.severity === "string" ? flag.severity : "",
  };
  if (fields.state === "end") seen.role = "end";
  if (fields.state === "start" || fields.state === "single") seen.role = "start";

  // Older apps say these things only in the sentence.
  switch (flag.kind) {
    case "clipboard_copy":
      if (/^editor /i.test(text)) seen.topic = "own_code";
      else if (/^statement /i.test(text)) seen.topic = "statement_copy";
      break;
    case "clipboard_paste":
      if (/^internal /i.test(text)) seen.topic = "own_code";
      break;
    case "media_initial_state":
      if (!/^camera off/i.test(text)) break;
      return [seen, { ...seen, id: `${seen.id}:camera`, topic: "camera_off" }];
    case "media_toggle":
      if (/^camera turned off/i.test(text)) seen.topic = "camera_off";
      else if (/^camera turned on/i.test(text)) {
        seen.topic = "camera_off";
        seen.role = "end";
      }
      break;
    case "focus_resumed":
    case "focus_loss_persistent":
    case "focus_episode_unresolved_at_session_end":
    case "system_sleep":
    case "system_woke":
      seen.seconds ??= awaySeconds(text);
      // "Persistent" says how long it has lasted so far; the others are over.
      if (seen.seconds !== null && flag.kind !== "focus_loss_persistent")
        seen.role = "end";
      break;
    case "display_configuration_changed": {
      const count = /(\d+)\s*(?:→|before,)\s*(\d+)/.exec(text);
      if (!count) break;
      const [before, now] = [Number(count[1]), Number(count[2])];
      const mirrored = /repeat the picture/i.test(text);
      const least = mirrored ? 0 : 1;
      if (now > least && now >= before) {
        seen.topic = mirrored ? "mirrored" : "second_screen";
      } else if (before > least && now <= least) {
        seen.topic = mirrored ? "mirrored" : "second_screen";
        seen.role = "end";
      }
      break;
    }
    case "blocked_app_started":
    case "blocked_app_resolved": {
      const names = programNames(text);
      if (names.length === 0) names.push("A program from the list");
      return names.map((name, index) => ({
        ...seen,
        id: `${seen.id}:${index}`,
        subject: name,
      }));
    }
  }
  if (seen.topic === "focus" && !seen.subject) {
    const program = windowsProgram(text);
    if (program) seen.subject = programName(program);
  }
  return [seen];
}

/** What the app filed as a help request, told like any other entry. */
function readAppReport(help: HelpInput): FlagInput {
  const toggle = help.category.startsWith("media_toggle");
  return {
    uid: `help:${help.uid}`,
    kind: toggle ? "media_toggle" : help.category,
    detail: help.message,
    created_at: help.created_at,
    has_image: false,
  };
}

function toEpisodes(entries: Seen[]): Episode[] {
  const episodes: Episode[] = [];
  const latest = new Map<string, Episode>();
  for (const entry of entries) {
    const topic = entry.topic === "undescribed" ? null : topicOf(entry.topic);
    // Focus: the page and the system each write one, and only one has a name.
    const key = entry.episode
      ? `${entry.topic} ${entry.episode}`
      : `${entry.topic} ${entry.topic === "focus" ? "" : entry.topic === "undescribed" ? entry.kind : entry.subject}`;
    const open = latest.get(key);
    const gap = open ? entry.at - open.last : Infinity;
    const same =
      open &&
      (entry.episode !== "" ||
        // "Away 40 s" is about the absence that is still open.
        (entry.seconds !== null && !open.closed) ||
        (entry.role === "end"
          ? !open.closed || gap <= 3_000
          : (topic?.paired === true && !open.closed) ||
            gap <= (topic?.join ?? 0) * 1000));
    if (same) {
      // Back after it had ended is once more; a list that only changed is not.
      // A start without the end before it: that end was never reported.
      if (
        entry.role === "start" &&
        entry.seconds === null &&
        gap > (open.closed ? 3_000 : (topic?.join ?? 0) * 1000)
      )
        open.times++;
      if (entry.role === "end") {
        open.closed = true;
        open.seconds =
          entry.seconds ??
          Math.max(0, Math.round((entry.at - open.start) / 1000));
        open.times = Math.max(open.times, entry.times);
      } else {
        open.closed = false;
        if (entry.seconds !== null)
          open.seconds = Math.max(open.seconds ?? 0, entry.seconds);
      }
      open.subject ||= entry.subject;
      open.last = Math.max(open.last, entry.at);
      open.all.push(entry);
      continue;
    }
    const before =
      entry.role === "end" && entry.seconds !== null
        ? entry.at - entry.seconds * 1000
        : entry.at;
    const episode: Episode = {
      topic: entry.topic,
      kind: entry.kind,
      subject: entry.subject,
      episode: entry.episode,
      first: entry,
      start: before,
      last: entry.at,
      closed: entry.role === "end" || entry.tail.state === "single",
      seconds: entry.seconds,
      times: entry.times,
      all: [entry],
    };
    latest.set(key, episode);
    episodes.push(episode);
  }
  // Where the app writes at every look, the looks measure how long it lasted.
  // Everywhere else the time between two entries says nothing about a length.
  for (const episode of episodes) {
    if (episode.seconds !== null || episode.topic === "undescribed") continue;
    const apart = topicOf(episode.topic).sampled;
    if (!apart) continue;
    let seen = 0;
    for (let i = 1; i < episode.all.length; i++) {
      const gap = (episode.all[i].at - episode.all[i - 1].at) / 1000;
      if (gap <= apart) seen += gap;
    }
    if (seen >= 5) episode.seconds = Math.round(seen);
  }
  return episodes;
}

export function lengthLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ""}`;
}

function suffix(seconds: number | null, times: number) {
  if (times > 1)
    return `, ${times} times${seconds ? `, ${lengthLabel(seconds)} together` : ""}`;
  return seconds ? ` for ${lengthLabel(seconds)}` : "";
}

function toRow(episodes: Episode[]): IncidentRow {
  const first = episodes[0].first;
  const all = episodes.flatMap((episode) => episode.all);
  const known = episodes.every((episode) => episode.seconds !== null);
  const seconds = known
    ? episodes.reduce((sum, episode) => sum + (episode.seconds ?? 0), 0)
    : null;
  const times = episodes.reduce((sum, episode) => sum + episode.times, 0);
  const subject = episodes.find((episode) => episode.subject)?.subject ?? "";
  const field = (key: string) => first.tail[key] ?? "";
  const severity = all.some((entry) => entry.severity === "critical")
    ? "critical"
    : all.some((entry) => entry.severity === "warning")
      ? "warning"
      : "";
  const row = {
    id: `${first.topic}:${first.id}`,
    start: Math.min(...episodes.map((episode) => episode.start)),
    end: Math.max(...episodes.map((episode) => episode.last)),
    seconds,
    times,
    entries: new Set(all.map((entry) => entry.flagUid)).size,
    onward: false,
    ownTime: all.every((entry) => entry.ownTime),
    pictures: all
      .filter((entry) => entry.picture && entry.flagUid)
      .map((entry) => ({ uid: entry.flagUid as string, at: entry.at })),
    wrote: [...new Set(all.map((entry) => entry.text).filter(Boolean))],
  };
  if (first.topic === "undescribed") {
    const name = first.kind.replace(/_/g, " ") || "no name";
    return {
      ...row,
      topic: "undescribed",
      // Unexplained is not serious, unless the app itself said it matters.
      // "warning" says nothing: the server stores it when the app gave no weight.
      level: severity === "critical" ? "look" : "note",
      title: `Not described yet: ${name}${times > 1 ? `, ${times} times` : ""}`,
      unknown: "what it means: this page has no words for it",
      honest: "A newer version of the exam app can record things this page does not know.",
      todo: "Ask the AMS Access team.",
      check: null,
      reason: "",
      extra: "",
    };
  }
  const topic = topicOf(first.topic);
  const facts: Facts = {
    name:
      subject ||
      (first.topic === "focus" ? "" : "A program"),
    seconds,
    times,
    field,
    severity,
  };
  const level =
    typeof topic.level === "function" ? topic.level(facts) : topic.level;
  const open =
    topic.paired === true && episodes[episodes.length - 1].closed === false;
  const base =
    typeof topic.title === "function" ? topic.title(facts) : topic.title;
  const extra = [
    field("made_to_hide") === "yes" &&
      "This tool is made to stay unseen in interviews and exams.",
    field("ended_by") === "exam_end" || (open && level !== "blind" && level !== "note")
      ? "No end was reported."
      : "",
    topic.lasts &&
      (seconds === null
        ? "The app did not say how long it lasted."
        : !episodes[episodes.length - 1].closed &&
          "It lasted at least this long. No end was reported."),
  ]
    .filter(Boolean)
    .join(" ");
  return {
    ...row,
    topic: first.topic,
    level,
    title: `${base}${topic.oneRow ? (times > 1 ? `, ${times} times` : "") : suffix(seconds, times)}`,
    unknown: topic.unknown,
    honest: topic.honest,
    todo: topic.todo,
    check: topic.check ?? null,
    reason: topic.reason ?? "",
    onward: topic.paired ? open : topic.moment !== true,
    extra,
  };
}

const ORDER: Level[] = ["first", "look", "note", "setup", "blind"];

/** `now` closes the photo strip of an exam that is still running. */
export function readSitting(sitting: SittingInput, now: number | null = null) {
  const help = sitting.incidents ?? [];
  const flags = [
    ...(sitting.flags ?? []),
    ...(sitting.checks ?? []),
    ...help.filter((item) => isAppReport(item.category)).map(readAppReport),
  ].filter((flag) => flag && typeof flag.kind === "string");
  const about = flags.filter((flag) => ABOUT_CHECKS.has(flag.kind));
  const ids = new Set<string>();
  const found = flags
    .filter((flag) => !ABOUT_CHECKS.has(flag.kind))
    .flatMap(readFlag)
    .filter((entry) => !ids.has(entry.id) && ids.add(entry.id))
    .sort((a, b) => a.at - b.at);
  // A help request the app filed usually repeats an entry. It counts only
  // when that entry never arrived.
  const own = (entry: Seen) => !entry.flagUid?.startsWith("help:");
  const entries = found.filter(
    (entry) =>
      own(entry) ||
      !found.some(
        (other) =>
          own(other) &&
          other.topic === entry.topic &&
          other.subject === entry.subject &&
          Math.abs(other.at - entry.at) <= REPEATED_MS,
      ),
  );

  const groups = new Map<string, Episode[][]>();
  for (const episode of toEpisodes(entries)) {
    const topic =
      episode.topic === "undescribed" ? null : topicOf(episode.topic);
    const key = [
      episode.topic,
      episode.topic === "undescribed" ? episode.kind : episode.subject,
      episode.first.tail.place ?? "",
      episode.first.tail.phase ?? "",
    ].join("\n");
    const rows = groups.get(key) ?? [];
    const last = rows[rows.length - 1];
    const previous = last?.[last.length - 1];
    if (
      previous &&
      (topic?.oneRow ||
        topic === null ||
        episode.start - previous.last <= ROW_GAP_MS)
    )
      last.push(episode);
    else rows.push([episode]);
    groups.set(key, rows);
  }
  const rows = [...groups.values()].flat().map(toRow);
  const lasted = (row: IncidentRow) =>
    row.seconds ??
    (row.topic !== "undescribed" && topicOf(row.topic).paired
      ? Number.MAX_SAFE_INTEGER
      : 0);
  rows.sort(
    (a, b) =>
      ORDER.indexOf(a.level) - ORDER.indexOf(b.level) ||
      // Longest first; one whose end was never reported could be any length.
      (a.level === "first" || a.level === "look"
        ? lasted(b) - lasted(a) || b.end - a.end
        : 0) ||
      a.start - b.start ||
      a.id.localeCompare(b.id),
  );
  const level = (...wanted: Level[]) =>
    rows.filter((row) => wanted.includes(row.level));
  return {
    /** "Look first" and "worth a look", most important first. */
    toRead: level("first", "look"),
    notes: level("note"),
    setup: level("setup"),
    /** The times a check could not look, with what the app wrote. */
    blind: level("blind"),
    /** What a person wrote, never what the app filed by itself. */
    help: help.filter((item) => !isAppReport(item.category)),
    ...readChecks(sitting, rows, about, now),
  };
}

/** Seen, nothing seen, or could not look. Never fewer than three. */
export type CheckState = "seen" | "nothing" | "blind";
export const STATE_LABEL: Record<CheckState, string> = {
  seen: "Seen",
  nothing: "Nothing seen",
  blind: "Could not look",
};
export type CheckRow = {
  check: CheckName;
  label: string;
  state: CheckState;
  /** When and why it could not look. Can stand beside "seen". */
  gaps: {
    from: number | null;
    to: number | null;
    reason: string;
    /** About one program only. The check itself went on. */
    one?: true;
  }[];
  /** Seconds it ran of the seconds it should have; newer apps only. */
  ran: number | null;
  of: number | null;
};

/** A check that ran for this share of its time has looked. */
const LOOKED = 0.95;

function readChecks(
  sitting: SittingInput,
  rows: IncidentRow[],
  about: FlagInput[],
  now: number | null,
) {
  const found = new Map<CheckName, CheckRow>();
  const row = (check: CheckName) => {
    let item = found.get(check);
    if (!item) {
      item = {
        check,
        label: CHECK_LABEL[check],
        state: "blind",
        gaps: [],
        ran: null,
        of: null,
      };
      found.set(check, item);
    }
    return item;
  };

  // Newer apps say for how long each check ran. The last total of each run counts.
  const runs = new Map<string, { at: number; tail: TailFields }>();
  const starts = new Map<string, CheckRow["gaps"][number]>();
  const read = about
    .map((flag) => ({ flag, ...readDetail(flag.detail) }))
    .map((item) => ({ ...item, at: whenItHappened(item.flag, item.tail).at }))
    .sort((a, b) => a.at - b.at);
  for (const { flag, tail, at } of read) {
    if (!tail) continue;
    if (flag.kind === "check_coverage") runs.set(tail.run ?? "", { at, tail });
    if (flag.kind !== "check_unavailable" || !isCheck(tail.check ?? "")) continue;
    const check = tail.check as CheckName;
    const key = `${check} ${tail.episode ?? ""}`;
    const open = starts.get(key);
    if (tail.state === "end") {
      if (open) open.to = at;
      starts.delete(key);
      continue;
    }
    const reason = Object.hasOwn(REASON, tail.reason ?? "")
      ? REASON[tail.reason]
      : REASON.unknown;
    const gap: CheckRow["gaps"][number] =
      check === "programs" && tail.reason === "cannot_tell"
        ? {
            from: at,
            to: null,
            // Named only when staff have already read that it was open.
            reason: `${cleanName(tail.program) || "a program"} did not say whether it has a window open`,
            one: true,
          }
        : { from: tail.reason === "not_supported" ? null : at, to: null, reason };
    row(check).gaps.push(gap);
    if (tail.state === "start") starts.set(key, gap);
  }
  for (const { tail } of runs.values())
    for (const { check, ran, of } of readCoverage(tail.checks)) {
      if (!isCheck(check) || of === 0) continue;
      const item = row(check);
      item.ran = (item.ran ?? 0) + ran;
      item.of = (item.of ?? 0) + of;
    }

  for (const incident of rows) {
    if (!incident.check) continue;
    if (incident.level === "blind")
      row(incident.check).gaps.push({
        from: incident.start,
        to: incident.onward ? null : incident.end,
        reason: incident.reason,
      });
    else row(incident.check).state = "seen";
  }

  for (const item of found.values()) {
    // One silent program must not push the time the check stood still off the list.
    item.gaps.sort((a, b) => Number(a.one ?? false) - Number(b.one ?? false));
    if (item.state === "seen") continue;
    item.state =
      item.of !== null && item.ran !== null && item.ran >= item.of * LOOKED
        ? "nothing"
        : "blind";
    if (item.state === "blind" && item.gaps.length === 0)
      item.gaps.push({ from: null, to: null, reason: REASON.unknown });
  }

  const reported = runs.size > 0;
  const ended = sitting.session_status !== "active" && sitting.session_status !== "pending";
  const lastRun = [...runs.values()].pop();
  const order = Object.keys(CHECK_LABEL);
  return {
    checks: [...found.values()].sort(
      (a, b) => order.indexOf(a.check) - order.indexOf(b.check),
    ),
    photoGaps: readPhotoGaps(sitting, now),
    /** False for older apps: then no entry is no proof that a check ran. */
    coverageReported: reported,
    /** Who keeps silent about the checks, when nobody says how long they ran. */
    noCoverage: reported
      ? null
      : sitting.checks === undefined
        ? ("server" as const)
        : rows.some((row) => row.topic === "app_started")
          ? ("report" as const)
          : ("app" as const),
    /** Set when the app stopped reporting before the sitting was over. */
    silentAfter:
      reported && ended && lastRun && lastRun.tail.final !== "yes"
        ? lastRun.at
        : null,
  };
}

/**
 * Holes in the photo strip, also before the first and after the last. For an
 * exam that is still running the last hole reaches to `now` and has no end.
 */
export function readPhotoGaps(
  sitting: Pick<SittingInput, "photos" | "started_at" | "ended_at"> &
    Partial<Pick<SittingInput, "session_status">>,
  now: number | null = null,
) {
  const shots = sitting.photos.map((photo) => photo.captured_at);
  if (shots.length === 0) return [];
  const running =
    now !== null &&
    !sitting.ended_at &&
    (sitting.session_status === "active" ||
      sitting.session_status === "pending");
  const points = [
    ...(sitting.started_at ? [sitting.started_at] : []),
    ...shots,
    ...(sitting.ended_at ? [sitting.ended_at] : []),
    ...(running ? [new Date(now).toISOString()] : []),
  ];
  const gaps: { from: number; to: number | null; minutes: number }[] = [];
  for (let i = 1; i < points.length; i++) {
    const minutes = gapMinutes(points[i - 1], points[i]);
    if (minutes > 0)
      gaps.push({
        from: Date.parse(points[i - 1]),
        to:
          running && i === points.length - 1 ? null : Date.parse(points[i]),
        minutes,
      });
  }
  return gaps;
}
