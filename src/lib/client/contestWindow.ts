/** The start and end in the Reschedule form.
 *
 * A field nobody has touched is `null` and follows the contest, so a form
 * opened again after "Start now", or while a colleague moves the contest,
 * never shows or saves times that are no longer true. */
export type WindowEdits = { starts: string | null; ends: string | null };
export const NO_EDITS: WindowEdits = { starts: null, ends: null };

type Window = { starts_at: string; ends_at: string };

/** `datetime-local` wants local wall-clock, not an ISO instant. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** What Save would write, or null while the times make no window. A field
 * left alone, or set back to the minute it had, keeps its exact instant: the
 * input has no seconds. */
export function plannedWindow(contest: Window, edits: WindowEdits) {
  const pick = (edit: string | null, iso: string) => {
    if (edit === null || edit === toLocalInput(iso)) return iso;
    const at = new Date(edit);
    return Number.isNaN(at.getTime()) ? null : at.toISOString();
  };
  const starts_at = pick(edits.starts, contest.starts_at);
  const ends_at = pick(edits.ends, contest.ends_at);
  if (starts_at === null || ends_at === null) return null;
  if (!(new Date(ends_at) > new Date(starts_at))) return null;
  return {
    starts_at,
    ends_at,
    startsMoved: starts_at !== contest.starts_at,
    endsMoved: ends_at !== contest.ends_at,
  };
}

/** What the new times do at once, or "" when the contest stays as it is. */
export function windowEffect(live: boolean, next: Window, now: number): string {
  const ended = new Date(next.ends_at).getTime() <= now;
  const ahead = new Date(next.starts_at).getTime() > now;
  if (!live) return ended || ahead ? "" : "With these times the contest is live as soon as you save.";
  if (ended) return "The new end has already passed, so this ends the contest now.";
  if (ahead) return "The new start is still ahead, so this stops the contest until then.";
  return "";
}
