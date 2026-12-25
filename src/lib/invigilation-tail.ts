/**
 * Reading what the exam app wrote about itself.
 *
 * The API hands staff one line of text per event. Newer apps end that line
 * with a small tail of fields, ` [ams1 key=value key=value]`; older ones end
 * it with nothing. Everything here comes from a computer the candidate
 * controls, so nothing is trusted: names are cleaned and cut, numbers are
 * checked, and a line that does not parse is simply text.
 */

/**
 * The fields this site reads, by the names of the app's contract. A field that
 * is not in tests/app-contract/event-contract.json was never sent: the test
 * there asks for the reason.
 */
export const FIELDS_READ = [
  "id",
  "run",
  "episode",
  "state",
  "at",
  "seconds",
  "times",
  "program",
  "key",
  "made_to_hide",
  "category",
  "place",
  "phase",
  "action",
  "ended_by",
  "hidden_from_capture",
  "check",
  "reason",
  "checks",
  "final",
  "previous",
] as const;
export type TailField = (typeof FIELDS_READ)[number];
export type TailFields = Readonly<Partial<Record<TailField, string>>>;

const TAIL = / \[ams1 ([^\[\]]*)\]$/;
const FIELD = /^([a-z][a-z0-9_]{0,31})=(.*)$/;

/** Control characters, and marks that reverse, hide or join text on screen. */
const INVISIBLE =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff9-\ufffb]/g;

/** Text from the app, safe to put in a sentence. React escapes the markup. */
export function cleanText(value: unknown, max = 300): string {
  if (typeof value !== "string") return "";
  const text = value.replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();
  const letters = Array.from(text);
  return letters.length > max ? `${letters.slice(0, max - 1).join("")}…` : text;
}

export const cleanName = (value: unknown) => cleanText(value, 64);

export function readDetail(detail: unknown): {
  text: string;
  tail: TailFields | null;
} {
  const raw = typeof detail === "string" ? detail : "";
  const match = TAIL.exec(raw);
  if (!match) return { text: cleanText(raw), tail: null };
  // No prototype, so a field called "constructor" is only a field.
  const tail: Record<string, string> = Object.create(null);
  for (const part of match[1].split(" ")) {
    const field = FIELD.exec(part);
    // The first value wins, so nothing later in the line can replace it.
    if (!field || field[1] in tail) continue;
    try {
      tail[field[1]] = cleanText(decodeURIComponent(field[2]));
    } catch {
      // A broken escape loses its field, not the event.
    }
  }
  return { text: cleanText(raw.slice(0, match.index)), tail };
}

/** A whole number from a tail, or null. */
export function tailNumber(value: string | undefined, max = 604_800) {
  if (value === undefined || !/^\d{1,9}$/.test(value)) return null;
  const number = Number(value);
  return number <= max ? number : null;
}

export type Coverage = { check: string; ran: number; of: number };

/** `programs:7180/7200,face:6900/7200` */
export function readCoverage(value: string | undefined): Coverage[] {
  const seen = new Set<string>();
  const result: Coverage[] = [];
  for (const part of (value ?? "").split(",")) {
    const match = /^([a-z_]{1,32}):(\d{1,7})\/(\d{1,7})$/.exec(part);
    if (!match || seen.has(match[1])) continue;
    seen.add(match[1]);
    const of = Number(match[3]);
    result.push({ check: match[1], ran: Math.min(Number(match[2]), of), of });
  }
  return result;
}
