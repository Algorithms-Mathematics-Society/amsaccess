import { Redis } from "@upstash/redis";
import { INTERVIEW_SLOTS, LANES, type InterviewSlot, type Lane } from "./interviewSlots.ts";

// Redis when Upstash env is set. Otherwise an in-memory Map: per-instance
// only, so real deployments must set UPSTASH_REDIS_REST_URL/TOKEN. Hung off
// globalThis (like rateLimit.ts) so it survives dev module reloads and isn't
// re-created per module instance.
declare global {
  // eslint-disable-next-line no-var
  var __amsFinalsStore: Map<string, string> | undefined;
}
const memory = (globalThis.__amsFinalsStore ??= new Map<string, string>());

let redis: Redis | null = null;
function client(): Redis | null {
  // Upstash prints these as UPSTASH_REDIS_REST_URL/TOKEN, but the console
  // also offers them without the REST, and a name that silently does not
  // match leaves the store on its in-memory fallback: every write is lost
  // on the next request, which reads as "nothing was ever saved".
  const url =
    process.env.UPSTASH_REDIS_REST_URL ?? process.env.UPSTASH_REDIS_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.UPSTASH_REDIS_TOKEN;
  if (!url || !token) return null;
  return (redis ??= new Redis({ url, token }));
}

async function get(key: string): Promise<string | null> {
  const r = client();
  if (r) return (await r.get<string>(key)) ?? null;
  return memory.get(key) ?? null;
}
async function set(key: string, value: string): Promise<void> {
  const r = client();
  if (r) await r.set(key, value);
  else memory.set(key, value);
}
async function setNx(key: string, value: string): Promise<boolean> {
  const r = client();
  if (r) return (await r.set(key, value, { nx: true })) !== null;
  if (memory.has(key)) return false;
  memory.set(key, value);
  return true;
}
async function delIfEquals(key: string, value: string): Promise<void> {
  const r = client();
  if (r) {
    // Atomic compare-and-delete so a racing re-claim by someone else is never removed.
    await r.eval("if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0", [key], [value]);
  } else if (memory.get(key) === value) memory.delete(key);
}

const slotKey = (id: string) => `finals:slot:${id}`;
const userKey = (subject: string) => `finals:user:${subject}`;

export type MeetLinks = Record<Lane, string | null>;

export async function getMeetLinks(): Promise<MeetLinks> {
  const env = { A: process.env.INTERVIEW_MEET_LANE_A, B: process.env.INTERVIEW_MEET_LANE_B };
  const out = { A: null, B: null } as MeetLinks;
  for (const lane of LANES) out[lane] = (await get(`finals:meet:${lane}`)) ?? env[lane] ?? null;
  return out;
}

export function isHttpUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  try {
    const p = new URL(url).protocol;
    return p === "http:" || p === "https:";
  } catch {
    return false;
  }
}

export async function setMeetLink(lane: Lane, url: string): Promise<void> {
  if (!isHttpUrl(url)) throw new Error("Meet link must be an http(s) URL.");
  await set(`finals:meet:${lane}`, url);
}

const ELIGIBLE_KEY = "finals:eligible";

export async function getEligible(): Promise<string[]> {
  const raw = await get(ELIGIBLE_KEY);
  if (!raw) return [];
  try {
    const v: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? normalizeEmails(v) : [];
  } catch {
    return [];
  }
}

/** The allowlist holds whatever identifies a finalist to us.
 *
 *  Staff sign in through Cognito and are known by email. Finalists sign in
 *  with the printed credential from their slip, and that login id is the
 *  only thing we learn about them: the participant login returns a uid, a
 *  display name and a username, and no endpoint will give a participant's
 *  email to the portal. So the list takes either, and an entry is matched
 *  against whichever identifier the signed-in person actually has.
 */
export function normalizeEmails(emails: unknown[]): string[] {
  const clean = emails
    .filter((e): e is string => typeof e === "string")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 0 && !/\s/.test(e));
  return [...new Set(clean)].sort();
}

export async function setEligible(emails: string[]): Promise<void> {
  await set(ELIGIBLE_KEY, JSON.stringify(normalizeEmails(emails)));
}

/** Fails closed: an empty or unset list makes nobody eligible. */
export async function isEligible(email: string | null): Promise<boolean> {
  if (!email) return false;
  return (await getEligible()).includes(email.trim().toLowerCase());
}

/** True when the list names any one of the identifiers this person has. */
export async function isAnyEligible(
  identifiers: ReadonlyArray<string | null>,
): Promise<boolean> {
  const list = await getEligible();
  return identifiers.some(
    (id) => !!id && list.includes(id.trim().toLowerCase()),
  );
}

export type InterviewState = {
  slots: InterviewSlot[];
  taken: Record<string, boolean>;
  mySlotId: string | null;
  meet: MeetLinks;
};

export async function getState(subject: string): Promise<InterviewState> {
  const [mine, meet, holders] = await Promise.all([
    get(userKey(subject)),
    getMeetLinks(),
    Promise.all(INTERVIEW_SLOTS.map((s) => get(slotKey(s.id)))),
  ]);
  const taken: Record<string, boolean> = {};
  INTERVIEW_SLOTS.forEach((s, i) => (taken[s.id] = holders[i] !== null));
  // Reverse index can be stale if a claim crashed midway; trust the slot key.
  const mySlotId = mine && (await get(slotKey(mine))) === subject ? mine : null;
  return { slots: INTERVIEW_SLOTS, taken, mySlotId, meet };
}

export type ClaimResult = { ok: true; slotId: string } | { ok: false; reason: "taken" | "invalid" };

export async function claimSlot(subject: string, slotId: string): Promise<ClaimResult> {
  if (!INTERVIEW_SLOTS.some((s) => s.id === slotId)) return { ok: false, reason: "invalid" };
  const previous = await get(userKey(subject));
  if (previous === slotId && (await get(slotKey(slotId))) === subject) return { ok: true, slotId };

  // NX is the atomicity guarantee: two users can never win the same slot.
  // A retry by the same user after a half-finished claim also succeeds.
  if (!(await setNx(slotKey(slotId), subject)) && (await get(slotKey(slotId))) !== subject) {
    return { ok: false, reason: "taken" };
  }
  await set(userKey(subject), slotId);
  if (previous && previous !== slotId) await delIfEquals(slotKey(previous), subject);
  return { ok: true, slotId };
}

/** Participant-safe view: only the link for the caller's own booked lane. */
export async function getParticipantState(subject: string) {
  const { meet, ...state } = await getState(subject);
  const lane = state.slots.find((s) => s.id === state.mySlotId)?.lane;
  return { ...state, myMeetLink: lane ? meet[lane] : null };
}
export type ParticipantState = Awaited<ReturnType<typeof getParticipantState>>;
