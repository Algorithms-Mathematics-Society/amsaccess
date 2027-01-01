export type Answer = {
  state: "done" | "refused" | "unknown";
  why: string;
  /** Every further request would get the same answer. */
  stop?: boolean;
  /** The server takes no more for now: how long it asks to wait, 0 if it does not say. */
  waitMs?: number;
};

export type SendState =
  | Answer["state"]
  | "queued"
  | "sending"
  /** Not needed: it has one already, or it is not waiting any more. */
  | "skipped"
  | "unsent";

export type SendRow<T> = { item: T; state: SendState; why: string };

/** Reads what the server has. `wasSent`: a request went out and got no answer. */
export type Check<T> = () => Promise<
  ((item: T, wasSent: boolean) => "done" | "open" | "unknown") | null
>;

const AT_ONCE = 4;
/** A server that lets this many wait in a row is not asked further. */
const GIVE_UP_AFTER = 8;

/** Whoever stands at the console may ask again after this, whatever was named. */
const LONGEST_WAIT = 5 * 60_000;

/** `Retry-After` is a number of seconds or a date. */
function waitFor(retryAfter: string | null, now: number): number {
  const seconds = Number(retryAfter || NaN);
  const ms = Number.isNaN(seconds)
    ? Date.parse(retryAfter ?? "") - now
    : seconds * 1000;
  return Number.isNaN(ms) ? 0 : Math.min(Math.max(0, ms), LONGEST_WAIT);
}

/** Status 0 is no answer at all. */
export function answerFor(
  status: number,
  reason = "",
  retryAfter: string | null = null,
  now = Date.now(),
): Answer {
  if (status >= 200 && status < 300) return { state: "done", why: "" };
  if (status === 401)
    return {
      state: "refused",
      why: "You have been signed out. Close this window, sign in again, then come back.",
      stop: true,
    };
  if (status === 403)
    return {
      state: "refused",
      why: reason || "Your role may not do this.",
      stop: true,
    };
  if (status === 429)
    return {
      state: "refused",
      why: "The server takes no more requests for now.",
      stop: true,
      waitMs: waitFor(retryAfter, now),
    };
  // The gateway answers here, and the server behind it may have done it.
  if (status === 0 || status >= 500)
    return { state: "unknown", why: "The server gave no clear answer." };
  return { state: "refused", why: reason || "The server refused it." };
}

const NOT_KNOWN =
  "No clear answer from the server, so this may or may not have been done.";

/**
 * Sends one request per row, a few at a time, and never one that may have
 * arrived already: the server's own list is read before the first request and
 * after a lost answer. Rows that are done stay as they are, so the result of a
 * run can be handed in again.
 */
export async function sendEach<T>(
  given: SendRow<T>[],
  {
    check,
    send,
    stillNeeded,
    stopped,
    onChange,
  }: {
    check: Check<T>;
    send: (item: T) => Promise<Answer>;
    /** Why this one is not needed any more. Empty when it is. */
    stillNeeded: (item: T) => string;
    stopped: () => boolean;
    onChange: (rows: SendRow<T>[]) => void;
  },
): Promise<{
  rows: SendRow<T>[];
  checked: boolean;
  /** Set when the server asked to wait before anything more is sent. */
  waitMs: number | null;
}> {
  let rows = given;
  const set = (at: number, state: SendState, why = "") => {
    rows = rows.map((row, n) => (n === at ? { ...row, state, why } : row));
    onChange(rows);
  };

  const has = await check();
  if (!has) {
    rows = rows.map((row) =>
      row.state === "queued"
        ? { ...row, state: "unsent" as const, why: "Not sent." }
        : row,
    );
    onChange(rows);
    return { rows, checked: false, waitMs: null };
  }
  const turns: number[] = [];
  rows = rows.map((row, at) => {
    if (row.state === "done" || row.state === "skipped") return row;
    const wasSent = row.state === "unknown";
    const known = has(row.item, wasSent);
    if (known === "done")
      return wasSent
        ? { ...row, state: "done" as const, why: "" }
        : { ...row, state: "skipped" as const, why: "Already done." };
    if (known === "unknown") return row;
    turns.push(at);
    return { ...row, state: "queued" as const, why: "" };
  });
  onChange(rows);

  let ended = "";
  let silent = 0;
  let waitMs: number | null = null;
  const lost: number[] = [];
  const worker = async () => {
    for (let at = turns.shift(); at !== undefined; at = turns.shift()) {
      if (!ended && stopped()) ended = "You stopped it.";
      if (ended) {
        set(at, "unsent", `Not sent. ${ended}`);
        continue;
      }
      const { item } = rows[at];
      const why = stillNeeded(item);
      if (why) {
        set(at, "skipped", why);
        continue;
      }
      set(at, "sending");
      const answer = await send(item).catch(() => answerFor(0));
      silent = answer.state === "unknown" ? silent + 1 : 0;
      if (answer.waitMs !== undefined)
        waitMs = Math.max(waitMs ?? 0, answer.waitMs);
      if (answer.stop) ended ||= answer.why;
      else if (silent >= GIVE_UP_AFTER)
        ended ||= "The server does not answer.";
      if (answer.state === "unknown") lost.push(at);
      set(at, answer.state, answer.why);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));

  if (lost.length > 0) {
    const now = await check();
    for (const at of lost) {
      const known = now?.(rows[at].item, true) ?? "unknown";
      if (known === "done") set(at, "done");
      else if (known === "open")
        set(at, "refused", "The server did not answer, and it was not done.");
      else set(at, "unknown", NOT_KNOWN);
    }
  }
  return { rows, checked: true, waitMs };
}

const LEFT: SendState[] = ["refused", "unknown", "unsent"];
export const toRetry = <T>(rows: SendRow<T>[]) =>
  rows.filter((row) => LEFT.includes(row.state));

export function runSummary<T>(rows: SendRow<T>[]) {
  const count = (...states: SendState[]) =>
    rows.filter((row) => states.includes(row.state)).length;
  return {
    total: rows.length,
    done: count("done"),
    skipped: count("skipped"),
    left: count(...LEFT),
    unknown: count("unknown"),
    settled: rows.length - count("queued", "sending"),
  };
}
