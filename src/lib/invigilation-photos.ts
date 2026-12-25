import { holeMinutes } from "./invigilation-timeline.ts";
import type { Coverage } from "./invigilation-tail.ts";

/**
 * For which minutes of a sitting a photo was due.
 *
 * One sitting of the server can hold several visits to the exam: the app
 * closed and came back, or staff reopened a session that was submitted. The
 * time between two visits is no hole in the photos. It is said separately and
 * never left out, because the exam clock may have run on in it.
 */

/** A report of the app: until `at`, the checks of `run` were due for `of` seconds. */
export type RunReport = { run: string; at: number; of: number; final: boolean };
/** Any entry with a time of its own, from the same start of the app. */
export type RunSign = { run: string; at: number };
/** A time in which the exam was open. `closed`: the app itself said it was over. */
export type Visit = { from: number; to: number; closed: boolean };

export type PhotoGap = { from: number; to: number | null; minutes: number };
/** `closed`: the exam was left in the ordinary way. Otherwise the app went
 *  silent and nobody knows when it stopped. */
export type Away = PhotoGap & { closed: boolean };

/** Marks of the same moment, written one after the other, are this close. */
const SAME_MOMENT_MS = 60_000;

export const dueSeconds = (checks: readonly Coverage[]) =>
  Math.max(0, ...checks.map((check) => check.of));

/**
 * The visits, from what the app reported at 2 minutes, every hour and when the
 * exam was left. Its totals go on over all visits of one start of the app.
 */
export function readVisits(
  reports: readonly RunReport[],
  signs: readonly RunSign[],
): Visit[] {
  const visits: Visit[] = [];
  const runs = new Map<string, RunReport[]>();
  for (const report of [...reports].sort((a, b) => a.at - b.at))
    runs.set(report.run, [...(runs.get(report.run) ?? []), report]);
  for (const [run, told] of runs) {
    let open: Visit | null = null;
    let before = 0;
    for (const { at, of, final } of told) {
      if (!open) {
        open = { from: at - Math.max(0, of - before) * 1000, to: at, closed: false };
        visits.push(open);
      }
      open.to = at;
      if (!final) continue;
      open.closed = true;
      before = of;
      open = null;
    }
    // It never said goodbye: it was open at least until its last entry.
    if (open)
      for (const sign of signs)
        if (sign.run === run) open.to = Math.max(open.to, sign.at);
  }
  return visits.sort((a, b) => a.from - b.from);
}

type Sitting = {
  photos: { captured_at: string; kind?: string }[];
  started_at: string | null;
  ended_at: string | null;
  session_status?: string;
};

/**
 * The holes in the photos, also before the first and after the last, and the
 * times in which none was due. For an exam that is still running the last one
 * reaches to `now` and has no end.
 */
export function readPhotoTime(
  sitting: Sitting,
  now: number | null = null,
  visits: readonly Visit[] = [],
): { gaps: PhotoGap[]; away: Away[] } {
  // By time: a later visit can carry the lower numbers.
  const photos = sitting.photos
    .map((photo) => ({ at: Date.parse(photo.captured_at), kind: photo.kind }))
    .sort((a, b) => a.at - b.at);
  const shots = photos.map((photo) => photo.at);
  const start = sitting.started_at ? Date.parse(sitting.started_at) : null;
  const running =
    now !== null &&
    !sitting.ended_at &&
    (sitting.session_status === "active" || sitting.session_status === "pending");
  const end = sitting.ended_at ? Date.parse(sitting.ended_at) : running ? now : null;

  // The camera can be ready a moment before the paper is on the screen.
  const opened = visits.map(
    ({ from }) =>
      photos.find(
        ({ at, kind }) => kind === "entry" && at < from && from - at <= SAME_MOMENT_MS,
      )?.at ?? from,
  );
  const left = [
    ...visits.filter((visit) => visit.closed).map((visit) => visit.to),
    ...photos
      .filter(
        ({ at, kind }) =>
          kind === "exit" &&
          !visits.some(({ from, to }) => from < at && at < to - SAME_MOMENT_MS),
      )
      .map((photo) => photo.at),
  ];
  const signs = [...shots, ...visits.map((visit) => visit.to), ...(start === null ? [] : [start])];

  const leftAt = (at: number) =>
    left.some((mark) => mark <= at && at - mark <= SAME_MOMENT_MS);
  const away: { from: number; to: number; closed: boolean }[] = [];
  for (const from of left.sort((a, b) => a - b)) {
    // The last photo can arrive just after the exam was left.
    const next = [
      ...shots.filter((at) => at - from > SAME_MOMENT_MS),
      ...opened.filter((at) => at > from),
      ...(end !== null && end > from ? [end] : []),
    ];
    if (next.length === 0 || from < (away.at(-1)?.to ?? -Infinity)) continue;
    away.push({ from, to: Math.min(...next), closed: true });
  }
  for (const to of opened) {
    const from = signs.filter((at) => at < to).sort((a, b) => b - a)[0];
    if (from !== undefined && !leftAt(from)) away.push({ from, to, closed: false });
  }
  away.sort((a, b) => a.from - b.from);

  const open = (to: number) => running && to === end;
  const period = (from: number, to: number) => ({
    from,
    to: open(to) ? null : to,
    minutes: holeMinutes(to - from),
  });
  const gaps: PhotoGap[] = [];
  if (shots.length > 0) {
    const points = [
      ...(start === null ? [] : [start]),
      ...shots,
      ...(end === null ? [] : [end]),
    ];
    for (let i = 1; i < points.length; i++) {
      let from = points[i - 1];
      for (const time of away) {
        if (time.to <= from || time.from >= points[i]) continue;
        gaps.push(period(from, time.from));
        from = time.to;
      }
      gaps.push(period(from, points[i]));
    }
  }
  return {
    gaps: gaps.filter((gap) => gap.minutes > 0),
    away: away
      .map(({ from, to, closed }) => ({ ...period(from, to), closed }))
      .filter((time) => time.minutes > 0),
  };
}

/**
 * The photos with the holes between them, in the order of the strip. A hole
 * stands where it ended; one that ended after the last photo, or is still
 * open, stands at the end. Both lists are in order of time.
 */
export function stripParts<
  P extends { captured_at: string },
  H extends { to: number | null },
>(
  photos: readonly P[],
  holes: readonly H[],
): ({ photo: P; hole?: undefined } | { hole: H; photo?: undefined })[] {
  const parts: ReturnType<typeof stripParts<P, H>> = [];
  let next = 0;
  for (const photo of photos) {
    const at = Date.parse(photo.captured_at);
    for (; next < holes.length; next++) {
      const hole = holes[next];
      if (hole.to === null || hole.to > at) break;
      parts.push({ hole });
    }
    parts.push({ photo });
  }
  for (const hole of holes.slice(next)) parts.push({ hole });
  return parts;
}
