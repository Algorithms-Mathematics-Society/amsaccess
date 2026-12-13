"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * Who is on which team, for the tabs that are about people rather than setup.
 *
 * The Participants tab listed 127 names and the Leaderboard ranked them, and
 * neither could say which team anybody was on — in a team contest, the one
 * fact a organizer is looking for. The team round knew, but only the Team
 * Round tab asked, so the answer lived one tab away from every question.
 *
 * This is deliberately tolerant: a contest with no team round is the normal
 * case, and it must come back empty and quiet rather than erroring, because
 * both callers render the same table either way.
 */

export type TeamMember = {
  user_uid: string;
  display_name: string;
  username: string;
  part_label: string | null;
  absent: boolean;
};

export type TeamRow = {
  uid: string;
  number: number;
  name: string;
  members: TeamMember[];
};

export type Placement = { uid: string; name: string; number: number };

export function useTeamRoster(contestUid: string, enabled = true) {
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      const response = await fetch(
        `/api/org/contests/${encodeURIComponent(contestUid)}/team-round/teams`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        // 404 is the ordinary answer for a contest with no team round. Any
        // other refusal is a read that failed, not a contest without teams:
        // the last good list stays, or the Team column, its filter and the
        // people it was showing all vanish on one bad poll.
        if (response.status === 404) setTeams([]);
        setError(response.status === 404 ? "" : "Teams could not be read.");
        setLoaded(true);
        return;
      }
      const data: unknown = await response.json();
      setTeams(Array.isArray(data) ? (data as TeamRow[]) : []);
      setError("");
    } catch {
      setError("Teams could not be read.");
    } finally {
      setLoaded(true);
    }
  }, [contestUid, enabled]);

  useEffect(() => {
    void load();
  }, [load]);

  /** user_uid -> the team they sit on, for joining against any people table. */
  const byUser = useMemo(() => {
    const map = new Map<string, Placement & { part_label: string | null }>();
    for (const team of teams)
      for (const member of team.members ?? [])
        map.set(member.user_uid, {
          uid: team.uid,
          name: team.name,
          number: team.number,
          part_label: member.part_label,
        });
    return map;
  }, [teams]);

  const names = useMemo(
    () =>
      [...teams]
        .sort((a, b) => a.number - b.number)
        .map((t) => ({ uid: t.uid, name: t.name, number: t.number })),
    [teams],
  );

  return {
    teams,
    byUser,
    names,
    loaded,
    error,
    reload: load,
    any: teams.length > 0,
  };
}
