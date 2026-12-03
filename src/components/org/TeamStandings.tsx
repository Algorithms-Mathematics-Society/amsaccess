"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { startOrgPolling } from "@/lib/client/orgPolling";
import { SkeletonTable } from "@/components/org/Skeleton";
import {
  INTEGRATION_TONES,
  integrationState,
} from "@/lib/teamIntegrationState";

/**
 * How the teams are doing, which is the whole question in a team round.
 *
 * The Leaderboard tab ranked 127 individuals and said nothing about teams,
 * even though the API had computed the team board all along — it was only
 * ever rendered inside the Team Round monitor, next to the setup controls.
 * So the one view staff wanted during a team contest was the one view the
 * scoreboard tab did not offer.
 *
 * Both halves of the server's board are shown: the team table, and the
 * per-person table that says which part each member took. The second is
 * what answers "who actually did the work", and it is only ever derived
 * here from the same read.
 */

type Performance = {
  score: number;
  rank: number | null;
  median_ns: number | null;
  iqr_ns: number | null;
  pending: boolean;
} | null;

type TeamRow = {
  rank: number;
  uid: string;
  number: number;
  name: string;
  score: number;
  solved: number;
  penalty: number;
  integration_passed: boolean;
  /** What the suite said, as distinct from what it earned. */
  integration_verdict: string | null;
  /** Parts that ran on the setter's reference instead of the team's work. */
  integration_substituted: string[];
  integration_failing_parts: string[];
  integration_tests: { passed: number; total: number } | null;
  revision: number | null;
  performance: Performance;
};


type IndividualRow = {
  rank: number;
  user_uid: string;
  username: string;
  display_name: string;
  team: string;
  part_label: string | null;
  score: number;
  qualifying: boolean;
};

type Board = {
  revision: number;
  benchmark: {
    input_sha256: string | null;
    best_median_ns: number | null;
  } | null;
  teams: TeamRow[];
  individuals?: IndividualRow[];
};

const POLL_MS = 20_000;

/** Nanoseconds are unreadable at a glance; the eye wants one unit. */
function duration(ns: number | null): string {
  if (ns === null || !Number.isFinite(ns)) return "—";
  if (ns < 1_000) return `${ns} ns`;
  if (ns < 1_000_000) return `${(ns / 1_000).toFixed(1)} µs`;
  if (ns < 1_000_000_000) return `${(ns / 1_000_000).toFixed(1)} ms`;
  return `${(ns / 1_000_000_000).toFixed(2)} s`;
}

export function TeamStandings({
  contestUid,
  live,
  onOpenParticipant,
}: {
  contestUid: string;
  live: boolean;
  onOpenParticipant?: (uid: string) => void;
}) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch(
        `/api/org/contests/${encodeURIComponent(contestUid)}/team-round/board`,
        { cache: "no-store" },
      );
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(
          (data as { error?: string } | null)?.error ??
            "The team board could not be read.",
        );
        return false;
      }
      setBoard(data as Board);
      setError("");
      return true;
    } catch {
      setError("The team board could not be read.");
      return false;
    } finally {
      setRefreshing(false);
      setLoaded(true);
    }
  }, [contestUid]);

  useEffect(() => {
    void load();
    return startOrgPolling(load, live ? POLL_MS : null, { immediate: false });
  }, [load, live]);

  if (!loaded) return <SkeletonTable rows={6} />;
  if (error && !board)
    return (
      <div className="rounded border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-2 rounded border border-amber-300 px-3 py-1.5 text-xs"
        >
          Retry
        </button>
      </div>
    );

  const teams = board?.teams ?? [];
  const individuals = board?.individuals ?? [];
  const benched = teams.some((t) => t.performance);
  // The fastest median in the round: what every other team is chasing.
  const best = board?.benchmark?.best_median_ns ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span>
          {teams.length} {teams.length === 1 ? "team" : "teams"}
          {board?.benchmark?.best_median_ns
            ? ` · fastest ${duration(board.benchmark.best_median_ns)}`
            : ""}
        </span>
        <button
          type="button"
          onClick={() => void load()}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 hover:text-slate-900"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
        {error && <span className="text-amber-700">{error}</span>}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2.5 w-16">Rank</th>
              <th className="px-4 py-2.5">Team</th>
              <th className="px-4 py-2.5">Members</th>
              <th className="px-4 py-2.5 text-right">Solved</th>
              <th className="px-4 py-2.5 text-right">Score</th>
              <th className="px-4 py-2.5 text-right">Penalty</th>
              <th className="px-4 py-2.5">Integration</th>
              {benched && <th className="px-4 py-2.5 text-right">Speed</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {teams.map((team) => {
              const roster = individuals.filter((i) => i.team === team.name);
              return (
                <tr key={team.uid}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {team.rank}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="font-medium text-slate-900">
                      {team.name}
                    </span>
                    <span className="ml-1.5 text-xs text-slate-400">
                      #{team.number}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">
                    {roster.length
                      ? roster
                          .map(
                            (m) =>
                              `${m.display_name}${m.part_label ? ` (${m.part_label})` : ""}`,
                          )
                          .join(", ")
                      : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right">{team.solved}</td>
                  <td className="px-4 py-2.5 text-right font-medium">
                    {team.score}
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-500">
                    {team.penalty}
                  </td>
                  <td className="px-4 py-2.5">
                    {(() => {
                      const state = integrationState(team);
                      return (
                        <div className="flex flex-col gap-0.5">
                          <span
                            className={`w-fit rounded-full border px-2 py-0.5 text-xs ${INTEGRATION_TONES[state.tone]}`}
                          >
                            {state.label}
                          </span>
                          {state.reason && (
                            <span className="text-xs leading-snug text-slate-500">
                              {state.reason}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  {benched && (
                    <td className="px-4 py-2.5 text-right text-xs">
                      {team.performance?.pending ? (
                        <span className="text-slate-400">running…</span>
                      ) : team.performance?.median_ns ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="font-medium text-slate-900">
                            {duration(team.performance.median_ns)}
                            {team.performance.rank !== null && (
                              <span className="ml-1 font-normal text-slate-400">
                                #{team.performance.rank}
                              </span>
                            )}
                          </span>
                          {/* The spread, because a median alone does not say
                              whether the number is worth chasing. */}
                          {team.performance.iqr_ns !== null && (
                            <span className="text-xs text-slate-400">
                              IQR {duration(team.performance.iqr_ns)}
                            </span>
                          )}
                          {best !== null && team.performance.median_ns > best && (
                            <span className="text-xs text-slate-400">
                              {(team.performance.median_ns / best).toFixed(2)}× fastest
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
            {teams.length === 0 && (
              <tr>
                <td
                  colSpan={benched ? 8 : 7}
                  className="px-4 py-10 text-center text-sm text-slate-500"
                >
                  No teams yet. Draw and publish them on the Team round tab.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {individuals.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">
            By person
          </h3>
          <p className="mb-2 text-xs text-slate-600">
            Which part each member took, and what it scored. Someone who never
            claimed a part is not qualifying.
          </p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 w-16">Rank</th>
                  <th className="px-4 py-2.5">Candidate</th>
                  <th className="px-4 py-2.5">Team</th>
                  <th className="px-4 py-2.5">Part</th>
                  <th className="px-4 py-2.5 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {individuals.map((person) => (
                  <tr key={person.user_uid}>
                    <td className="px-4 py-2.5 text-slate-700">
                      {person.qualifying ? person.rank : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenParticipant?.(person.user_uid)}
                        className="text-left font-medium text-slate-900 hover:underline"
                      >
                        {person.display_name}
                      </button>
                      <span className="ml-2 font-mono text-xs text-slate-400">
                        {person.username}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {person.team}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {person.part_label ?? (
                        <span className="text-amber-700">no part</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">{person.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
