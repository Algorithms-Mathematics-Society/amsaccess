"use client";

import { useApiQuery } from "@/lib/client/useApiQuery";
import { readRosterCounts, type RosterCounts } from "@/lib/client/rosterCounts";

/** Roster sizes of the given contests, read again when that set changes. */
export function useRosterCounts(uids: readonly string[]) {
  const key = uids.length ? `/api/org/contests#rosters:${[...uids].sort().join(",")}` : null;
  return useApiQuery<RosterCounts>(
    key,
    () => readRosterCounts(uids, (url) => fetch(url, { cache: "no-store" })),
    { staleMs: 0 },
  );
}
