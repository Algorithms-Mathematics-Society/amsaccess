/**
 * Who gets a contest through this site.
 *
 * Anyone can sign up here, and a contest's UID is not a secret, so being
 * signed in proves nothing. A real contest is taken in the AMS Access app:
 * its problems, invite code, submissions and scoreboard are for staff only,
 * whatever its state and whether or not the person joined it. A practice
 * contest has none of that to protect and stays open to the web room.
 *
 * This module holds that rule for everything the website itself answers. It
 * only ever takes away from what ams-api returned and never adds to it.
 *
 * What cannot be read is refused: an unknown role is not staff, and a contest
 * that does not say it is practice is a real one.
 */

import { callAmsApi, type ApiResult } from "@/lib/server/amsApi";

// The roles of ams-api's roles.py. Listed rather than ruled out, so a role
// added there gets nothing here until somebody decides that it should.
const READERS: readonly string[] = [
  "owner",
  "admin",
  "problemsetter",
  "contest_manager",
  "judge_manager",
];
/** Interns rehearse on practice contests. They may try the judge, and to
 *  them a real contest does not exist. */
const STAFF: readonly string[] = [...READERS, "intern"];

/** Answered with 403, in ams-api's own words where it has them. */
const REFUSALS = {
  submit: {
    allowed: STAFF,
    error:
      "Not submitted: this contest is taken in the AMS Access app. " +
      "Open it there and submit from your session.",
  },
  submissions: {
    allowed: STAFF,
    error: "Not shown: this contest is taken in the AMS Access app.",
  },
  scoreboard: {
    allowed: READERS,
    error: "join this contest to see its scoreboard",
  },
} as const;

type Contest = {
  uid?: unknown;
  is_practice?: unknown;
  joined?: unknown;
  problems?: unknown;
  invite_code?: unknown;
};

const isPractice = (contest: unknown) =>
  (contest as Contest | null)?.is_practice === true;

const contestPath = (uid: string) => `/contests/${encodeURIComponent(uid)}`;

function refused(status: number, error: string): ApiResult {
  return { ok: false, status, data: { error }, requestId: crypto.randomUUID() };
}

/** The caller's role, or the failed read: an outage must not look like a
 *  decision about the person. */
async function readRole(
  subject: string,
): Promise<{ failure: ApiResult; role?: undefined } | { role: string; failure?: undefined }> {
  const me = await callAmsApi<{ role?: unknown } | null>("GET", "/auth/me", null, subject);
  if (!me.ok) return { failure: me };
  return { role: typeof me.data?.role === "string" ? me.data.role : "" };
}

/**
 * A call to ams-api that answers with a contest or a list of them, cut down
 * to what this person may have. For joining by code too: which contest a code
 * belongs to is known only from the answer.
 */
export async function callForContests(
  method: "GET" | "POST",
  path: string,
  body: Record<string, unknown> | null,
  subject: string,
): Promise<ApiResult> {
  const [res, caller] = await Promise.all([
    callAmsApi(method, path, body, subject),
    readRole(subject),
  ]);
  if (!res.ok || (caller.role && READERS.includes(caller.role))) return res;

  const contests: unknown[] = Array.isArray(res.data) ? res.data : [res.data];
  if (contests.every(isPractice)) return res;
  if (caller.failure) return caller.failure;
  const cut = contests.map((contest) =>
    isPractice(contest)
      ? contest
      : { ...(contest as Contest), problems: [], invite_code: null },
  );
  return { ...res, data: Array.isArray(res.data) ? cut : cut[0] };
}

/** One contest, cut down to what this person may have. */
export function readContest(uid: string, subject: string): Promise<ApiResult> {
  return callForContests("GET", contestPath(uid), null, subject);
}

/** Why this person may not do `what` in this contest, or null. */
export async function contestRefusal(
  what: keyof typeof REFUSALS,
  uid: string,
  subject: string,
): Promise<ApiResult | null> {
  const { allowed, error } = REFUSALS[what];
  const caller = await readRole(subject);
  if (caller.failure) return caller.failure;
  if (allowed.includes(caller.role)) return null;
  const contest = await callAmsApi("GET", contestPath(uid), null, subject);
  if (!contest.ok) return contest;
  return isPractice(contest.data) ? null : refused(403, error);
}

/** Why this person may not read an organizer page's figures, or null. */
export async function staffRefusal(subject: string): Promise<ApiResult | null> {
  const caller = await readRole(subject);
  if (caller.failure) return caller.failure;
  return STAFF.includes(caller.role) ? null : refused(403, "insufficient role");
}

type OwnSubmission = { uid: string; created_at: string };

/**
 * The submissions of somebody without a staff role, newest first.
 *
 * A submission does not say which contest it belongs to, so they are read
 * contest by contest, from the practice contests this person is in.
 */
async function practiceSubmissions(
  subject: string,
): Promise<{ failure: ApiResult; rows?: undefined } | { rows: OwnSubmission[]; failure?: undefined }> {
  const list = await callAmsApi<Contest[]>("GET", "/contests", null, subject);
  if (!list.ok) return { failure: list };
  const reads = await Promise.all(
    list.data
      .filter((contest) => isPractice(contest) && contest.joined === true)
      .map((contest) =>
        callAmsApi<OwnSubmission[]>(
          "GET",
          `/submissions?contest_uid=${encodeURIComponent(String(contest.uid))}&limit=200`,
          null,
          subject,
        ),
      ),
  );
  const failure = reads.find((read) => !read.ok);
  if (failure) return { failure };
  return {
    rows: reads
      .flatMap((read) => read.data)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
  };
}

/** The caller's own submissions, in one contest or in all of them. */
export async function readSubmissions(
  contestUid: string | null,
  subject: string,
): Promise<ApiResult> {
  if (contestUid) {
    const query = `?contest_uid=${encodeURIComponent(contestUid)}`;
    return (
      (await contestRefusal("submissions", contestUid, subject)) ??
      callAmsApi("GET", `/submissions${query}`, null, subject)
    );
  }
  const caller = await readRole(subject);
  if (caller.failure) return caller.failure;
  if (STAFF.includes(caller.role)) return callAmsApi("GET", "/submissions", null, subject);
  const mine = await practiceSubmissions(subject);
  // 50 is how many the API sends when nobody asks for more.
  return mine.failure ?? { ok: true, status: 200, data: mine.rows.slice(0, 50), requestId: crypto.randomUUID() };
}

/** One of the caller's own submissions. */
export async function readSubmission(uid: string, subject: string): Promise<ApiResult> {
  const caller = await readRole(subject);
  if (caller.failure) return caller.failure;
  if (!STAFF.includes(caller.role)) {
    const mine = await practiceSubmissions(subject);
    if (mine.failure) return mine.failure;
    if (!mine.rows.some((row) => row.uid === uid)) return refused(404, "submission not found");
  }
  return callAmsApi("GET", `/submissions/${encodeURIComponent(uid)}`, null, subject);
}
