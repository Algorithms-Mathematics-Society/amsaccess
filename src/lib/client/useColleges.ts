"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { SessionRow } from "./orgNotifications";
import { startOrgPolling } from "./orgPolling";
import { useContestRead } from "./useContestRead";

/** At 10,000 people the roster is megabytes. */
const AGAIN_AFTER_MS = 5 * 60_000;

/**
 * The college of each person, by uid, from the roster of the contest.
 * `need` "once" is content with any roster this page has read already.
 */
export function useColleges(
  need: "no" | "once" | "current",
  sessions: SessionRow[],
) {
  const { data, error, refreshing, load } =
    useContestRead<{ user_uid: string; college?: string }[]>("participants");
  const readAt = useRef(0);
  const known = useRef(false);
  known.current = data !== null;
  useEffect(() => {
    if (need === "no") return;
    return startOrgPolling(
      async () => {
        const recent = Date.now() - readAt.current < AGAIN_AFTER_MS;
        if (known.current && (need === "once" || recent)) return;
        const read = await load();
        if (read !== false) readAt.current = Date.now();
        return read;
      },
      need === "current" ? 30_000 : null,
    );
  }, [need, load]);
  const colleges = useMemo(
    () => new Map((data ?? []).map((row) => [row.user_uid, row.college ?? ""])),
    [data],
  );
  // Somebody added to the contest since: read it again, once for each of them.
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (need !== "current" || data === null) return;
    const strangers = sessions.flatMap(({ user_uid: uid }) =>
      uid && !colleges.has(uid) && !asked.current.has(uid) ? [uid] : [],
    );
    if (strangers.length === 0) return;
    for (const uid of strangers) asked.current.add(uid);
    void load();
  }, [need, sessions, data, colleges, load]);
  const collegeOf = useCallback(
    (userUid: string) => colleges.get(userUid),
    [colleges],
  );
  return {
    collegeOf,
    loaded: data !== null,
    failed: error !== "" && !refreshing,
    load,
  };
}
