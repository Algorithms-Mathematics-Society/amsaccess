import { reportOrgResponse, startOrgPolling } from "./orgPolling.ts";
import { enteredParticipantKeys } from "./orgEntry.ts";
import { reuseNotificationRows, type SessionRow } from "./orgNotifications.ts";

export type SessionSnapshot = {
  rows: SessionRow[];
  entered: Set<string>;
  loaded: boolean;
  error: string;
  updatedAt: number | null;
  /** False when people are missing from the list. */
  complete: boolean;
  /** Says so on screen, as the start of a sentence. Empty when complete. */
  cut: string;
};
/**
 * The most sessions the API returns at once. Longer lists are read in pages.
 *
 * An API without pages sends the longest silent first and no total, so there a
 * list of exactly this length is taken as cut short: the people left out are
 * the ones working, and their absence must never read as "did not enter".
 */
export const SESSION_LIST_LIMIT = 5_000;

/** Decisions first, then the longest silent, as the API orders the roster.
 *  Stable, so a list already in that order is unchanged. */
function byAttention(rows: SessionRow[]): SessionRow[] {
  const silent = (row: SessionRow) => row.idle_seconds ?? 1e9;
  return [...rows].sort(
    (a, b) =>
      Number(b.resume_pending ?? false) - Number(a.resume_pending ?? false) ||
      silent(b) - silent(a),
  );
}

/** Every session, in as many pages as the API needs. `order=joined` never
 *  moves, so nobody slips between two pages. */
async function readSessions(
  page: (offset: number) => Promise<{ rows: SessionRow[]; total: number | null }>,
): Promise<{ rows: SessionRow[]; cut: string }> {
  const first = await page(0);
  let rows = first.rows;
  if (first.total === null)
    return {
      rows,
      cut:
        rows.length === SESSION_LIST_LIMIT
          ? `The server lists at most ${SESSION_LIST_LIMIT.toLocaleString()} sessions`
          : "",
    };
  let total = first.total;
  let most = total;
  let shrank = false;
  while (rows.length < total) {
    const next = await page(rows.length);
    // A session removed meanwhile moves the rest up by one, past the offset.
    shrank ||= next.total === null || next.total < total;
    total = next.total ?? total;
    most = Math.max(most, total);
    const seen = new Set(rows.map((row) => row.uid));
    const added = next.rows.filter((row) => !seen.has(row.uid));
    if (added.length === 0) break;
    rows = rows.concat(added);
  }
  return {
    rows,
    cut:
      rows.length < most || shrank
        ? `Only ${rows.length.toLocaleString()} of ${most.toLocaleString()} sessions could be read just now`
        : "",
  };
}
const empty = (): SessionSnapshot => ({
  rows: [],
  entered: new Set(),
  loaded: false,
  error: "",
  updatedAt: null,
  complete: true,
  cut: "",
});
export const emptySessionSnapshot = empty();

/** One live source per contest. No persisted cache or cross-account reuse. */
export function createOrgSessionStore(contestUid: string, dispose = () => {}) {
  let snapshot = empty();
  let entrySnapshot = {
    entered: snapshot.entered,
    loaded: snapshot.loaded,
    error: snapshot.error,
    complete: snapshot.complete,
    cut: snapshot.cut,
  };
  let generation = 0;
  let suspended = false;
  let flight: {
    controller: AbortController;
    promise: Promise<SessionRow[]>;
  } | null = null;
  const listeners = new Map<() => void, boolean>();
  const observers = new Set<() => void>();
  let stop: (() => void) | null = null;
  let polling: boolean | null = null;
  const publish = (patch: Partial<SessionSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    if (
      entrySnapshot.entered !== snapshot.entered ||
      entrySnapshot.loaded !== snapshot.loaded ||
      entrySnapshot.error !== snapshot.error ||
      entrySnapshot.cut !== snapshot.cut
    ) {
      entrySnapshot = {
        entered: snapshot.entered,
        loaded: snapshot.loaded,
        error: snapshot.error,
        complete: snapshot.complete,
        cut: snapshot.cut,
      };
    }
    listeners.forEach((_live, fn) => fn());
    observers.forEach((fn) => fn());
  };
  const currentFlight = () => flight;
  const refresh = (): Promise<SessionRow[]> => {
    if (suspended)
      return Promise.reject(
        new Error("Session changed. Reload before continuing."),
      );
    if (flight) return flight.promise;
    const controller = new AbortController();
    const epoch = generation;
    const aborted = new Promise<never>((_resolve, reject) => {
      controller.signal.addEventListener(
        "abort",
        () => reject(new Error("Sessions request cancelled or timed out.")),
        { once: true },
      );
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const page = async (offset: number) => {
      // Each page has the full time.
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), 12_000);
      const response = await Promise.race([
        fetch(
          `/api/org/contests/${encodeURIComponent(contestUid)}/invigilation?view=sessions&order=joined&limit=${SESSION_LIST_LIMIT}${offset ? `&offset=${offset}` : ""}`,
          { cache: "no-store", signal: controller.signal },
        ),
        aborted,
      ]);
      if (!controller.signal.aborted && epoch === generation)
        reportOrgResponse(response.status);
      if (!response.ok) throw new Error("Could not update sessions.");
      const data: unknown = await Promise.race([response.json(), aborted]);
      if (!Array.isArray(data)) throw new Error("Invalid sessions response.");
      if (controller.signal.aborted || epoch !== generation)
        throw new Error("Session changed. Reload before continuing.");
      const total = parseInt(response.headers.get("X-Total-Count") ?? "", 10);
      return {
        rows: data as SessionRow[],
        total: Number.isNaN(total) ? null : total,
      };
    };
    const promise = (async () => {
      try {
        const read = await readSessions(page);
        const rows = reuseNotificationRows(
          snapshot.rows,
          byAttention(read.rows),
        );
        publish({
          rows,
          entered: enteredParticipantKeys(rows, snapshot.entered),
          loaded: true,
          error: "",
          updatedAt: Date.now(),
          complete: read.cut === "",
          cut: read.cut,
        });
        return rows;
      } catch (error) {
        if (epoch === generation)
          publish({ error: "Entry status could not refresh." });
        throw error;
      } finally {
        clearTimeout(timer);
        if (currentFlight()?.controller === controller) flight = null;
      }
    })();
    flight = { controller, promise };
    return promise;
  };
  const reset = () => {
    suspended = true;
    generation++;
    flight?.controller.abort();
    flight = null;
    stop?.();
    stop = null;
    snapshot = empty();
    publish({ error: "Session changed. Reload this page before continuing." });
  };
  const store = {
    getSnapshot: () => snapshot,
    // Display-only observers share updates without starting reads or extending
    // the lifetime of the active tab subscription.
    observe(listener: () => void) {
      observers.add(listener);
      return () => {
        observers.delete(listener);
      };
    },
    getEntrySnapshot: () => entrySnapshot,
    refresh,
    async refreshAfterWrite() {
      const epoch = generation;
      await flight?.promise.catch(() => {});
      if (epoch !== generation)
        throw new Error("Session source changed before refresh.");
      return refresh();
    },
    subscribe(listener: () => void, live = true) {
      listeners.set(listener, live);
      if (listeners.size === 1)
        window.addEventListener("ams:org-session-reset", reset);
      const wantsPolling = [...listeners.values()].some(Boolean);
      if (!suspended && (!stop || polling !== wantsPolling)) {
        stop?.();
        polling = wantsPolling;
        stop = startOrgPolling(refresh, wantsPolling ? 10_000 : null, {
          immediate: false,
        });
      }
      // A newly opened tab gets a current read, even if an older snapshot exists.
      if (!suspended && document.visibilityState !== "hidden")
        void refresh().catch(() => {});
      return () => {
        listeners.delete(listener);
        queueMicrotask(() => {
          if (!listeners.size) {
            generation++;
            stop?.();
            stop = null;
            flight?.controller.abort();
            flight = null;
            window.removeEventListener("ams:org-session-reset", reset);
            snapshot = empty();
            entrySnapshot = {
              entered: snapshot.entered,
              loaded: snapshot.loaded,
              error: snapshot.error,
              complete: snapshot.complete,
              cut: snapshot.cut,
            };
            observers.forEach((fn) => fn());
            dispose();
          } else {
            const wantsPolling = [...listeners.values()].some(Boolean);
            if (!suspended && polling !== wantsPolling) {
              stop?.();
              polling = wantsPolling;
              stop = startOrgPolling(refresh, wantsPolling ? 10_000 : null, {
                immediate: false,
              });
            }
          }
        });
      };
    },
  };
  return store;
}
const stores = new Map<string, ReturnType<typeof createOrgSessionStore>>();
export function getOrgSessionStore(contestUid: string) {
  let store = stores.get(contestUid);
  if (!store) {
    const created = createOrgSessionStore(contestUid, () => {
      if (stores.get(contestUid) === created) stores.delete(contestUid);
    });
    stores.set(contestUid, created);
    store = created;
  }
  return store;
}
