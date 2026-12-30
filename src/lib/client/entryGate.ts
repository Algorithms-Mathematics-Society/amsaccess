import type { Override, ReadinessRow } from "./issuesInbox.ts";
import type { SessionRow } from "./orgNotifications.ts";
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

/** The checks that can stop a candidate in setup, by the names the app asks waivers for. */
export const SETUP_CHECKS = ["camera", "external_display", "restricted_apps"];

/**
 * The sessions, by uid, that may be stopped in setup with nothing to waive in
 * the reports: the app sends its report only at the last step. "Active" does
 * not mean "in the exam", because whoever begins setup after the start is
 * active at once. A passed report or an entry photo does.
 */
export function stoppedInSetup(
  sessions: SessionRow[],
  { readiness }: Pick<EntryGate, "readiness">,
): Set<string> {
  const stopped = new Set<string>();
  if (!readiness.loaded && !readiness.failed) return stopped;
  // The name too: one computer can serve several people, one after the other.
  const key = (row: { device_fingerprint?: string; display_name: string }) =>
    `${row.device_fingerprint}\n${row.display_name}`;
  const passed = new Set<string>();
  const waivedThere = new Set<string>();
  for (const row of readiness.rows)
    if (row.passed) passed.add(key(row));
    else if (row.failed_checks.length > 0) waivedThere.add(key(row));
  for (const row of sessions) {
    if (!row.device_fingerprint || waivedThere.has(key(row))) continue;
    if (
      row.status === "pending" ||
      (row.status === "active" &&
        !row.has_entry_photo &&
        !passed.has(key(row)))
    )
      stopped.add(row.uid);
  }
  return stopped;
}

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
