import type { Override, ReadinessRow } from "./issuesInbox.ts";
import type { WholeList } from "./wholeList.ts";

/** One list the entry gate reads. A failed read keeps the rows of the last good one. */
export type GateList<T> = WholeList<T> & {
  /** Whether it was ever read. Until then an empty list says nothing. */
  loaded: boolean;
  /** Whether the last read failed. */
  failed: boolean;
};

export type EntryGate = {
  readiness: GateList<ReadinessRow>;
  overrides: GateList<Override>;
};

const unread = { rows: [], cut: "", loaded: false, failed: false };
export const UNREAD_GATE: EntryGate = { readiness: unread, overrides: unread };

/** The most device reports the API sends at once. */
export const ROWS_AT_ONCE = 500;
/** Where an API without a total stops listing waivers, whatever it is asked for. */
export const WAIVERS_AT_ONCE = 200;

/** Everything about the entry gate that this page cannot be sure of, in sentences. */
export function gateDoubts({ readiness, overrides }: EntryGate): string[] {
  const doubts: string[] = [];
  if (readiness.failed)
    doubts.push(
      readiness.loaded
        ? "Device checks could not be refreshed, so a computer blocked since then is missing here. Retrying automatically."
        : "Device checks could not be loaded, so nobody blocked at the entry gate is shown here. Retrying automatically.",
    );
  if (readiness.cut)
    doubts.push(
      `${readiness.cut}, newest first. A computer that was blocked earlier may be missing here.`,
    );
  if (overrides.failed)
    doubts.push(
      `Waivers could not be ${overrides.loaded ? "refreshed" : "loaded"}, so a computer with a waiver may still look blocked. Retrying automatically.`,
    );
  if (overrides.cut)
    doubts.push(
      `${overrides.cut}, newest first. A computer with an older waiver may still look blocked.`,
    );
  return doubts;
}
