/** How many people are on a contest's roster, from the counts the credential
 * plan already returns. The contest list does not carry this number. */
export type RosterPlan = {
  ready: number;
  holders: number;
  no_email: number;
  no_credential: number;
  /** Absent on a server that counts revoked logins under `no_credential`. */
  revoked?: number;
};

export type RosterCounts = {
  /** People per contest uid. A contest missing here was not counted. */
  people: Record<string, number>;
  /** Contests whose roster this account may not open. */
  hidden: number;
  /** Contests whose roster could not be read. */
  failed: number;
};

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Null when the answer is not a plan. */
export function rosterSize(plan: unknown): number | null {
  if (typeof plan !== "object" || plan === null) return null;
  const p = plan as RosterPlan;
  const parts = [p.ready, p.holders, p.no_email, p.no_credential, p.revoked ?? 0];
  return parts.every(isCount) ? parts.reduce((sum, n) => sum + n, 0) : null;
}

/** Reads each roster on its own, so one bad answer never hides the others. */
export async function readRosterCounts(
  uids: readonly string[],
  read: (url: string) => Promise<Response>,
): Promise<RosterCounts> {
  const counts: RosterCounts = { people: {}, hidden: 0, failed: 0 };
  await Promise.all(
    uids.map(async (uid) => {
      try {
        const res = await read(`/api/org/contests/${encodeURIComponent(uid)}/credentials`);
        if (res.status === 403 || res.status === 404) {
          counts.hidden += 1;
          return;
        }
        const size = res.ok ? rosterSize(await res.json()) : null;
        if (size === null) counts.failed += 1;
        else counts.people[uid] = size;
      } catch {
        counts.failed += 1;
      }
    }),
  );
  return counts;
}
