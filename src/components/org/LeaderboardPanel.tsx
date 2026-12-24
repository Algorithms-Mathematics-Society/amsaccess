"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useContestRead } from "@/lib/client/useContestRead";
import { useOrgSessions } from "@/lib/client/useOrgSessions";
import { groupLeaderboardByEntry, withWorkAsEntry } from "@/lib/client/orgEntry";
import {
  rankText,
  sharedRanks,
  showsApiRanks,
} from "@/lib/client/sharedRanks.ts";
import { RowPager, usePagedRows } from "@/components/org/RowPager";
import { startOrgPolling } from "@/lib/client/orgPolling";
import { formatSpeedup } from "@/lib/benchStandings.ts";
import { SkeletonTable } from "@/components/org/Skeleton";
import { PeopleFilters } from "@/components/org/PeopleFilters";
import {
  NO_FILTER,
  applyPeopleFilter,
  optionsFrom,
  type PeopleFilter,
} from "@/lib/client/peopleFilter.ts";
import { ParticipantModal } from "@/components/org/ParticipantModal";
import { Download, Lock, Presentation, RefreshCw } from "lucide-react";
import {
  presentationNeedsMore,
  type LastRank,
} from "@/lib/client/leaderboardPresentation.ts";
import {
  LeaderboardPresent,
  PRESENT_BUTTON_ID,
  requestPresentationFullscreen,
} from "@/components/org/LeaderboardPresent";
import { TeamStandings } from "@/components/org/TeamStandings";
import { useTeamRoster } from "@/lib/client/useTeamRoster";

/**
 * Where the contest actually stands.
 *
 * The console could tell you a thousand submissions had been judged and not
 * who was winning. The scoreboard existed — contestants see it — but staff
 * had only the submissions firehose and a CSV, and a CSV is not something
 * you watch.
 *
 * Staff see through a freeze, deliberately: a frozen board is for the hall,
 * and the person who has to spot a broken problem in the last half hour
 * needs the real one. It says so rather than quietly showing a different
 * board from the one everybody else is looking at.
 */

type Cell = {
  label: string;
  attempts: number;
  solved: boolean;
  partial: number;
  penalty_minutes: number;
  solved_at_minutes: number | null;
  /** IOI contests: best points on this problem. */
  score?: number;
  /** Benchmarking rounds: best timing so far, against the starter. */
  speedup?: number | null;
  median_ns?: number | null;
  timing?: boolean;
};

type Row = {
  rank: number;
  user_uid: string;
  username: string;
  display_name: string;
  solved: number;
  penalty: number;
  score: number;
  partial: number;
  /** Benchmarking rounds: the average the rank comes from. */
  speedup?: number | null;
  cells: Record<string, Cell>;
};

type Scoreboard = {
  contest_uid: string;
  scoring_mode?: string;
  frozen: boolean;
  generated_at: string;
  rows: Row[];
  /** Only on a page of the board, from an API that has them. */
  total?: number;
  last_rank?: LastRank;
};

/** Past this many people the projector reads the top of the board, not all of
 *  it: at 10,000 the whole is about 16 MB, every eight seconds. */
const WHOLE_BOARD_ROWS = 200;

const POLL_MS = 20_000;
/** A hall is watching, and one screen asks. */
const PRESENT_POLL_MS = 8_000;
/** The roster only supplies colleges and systems here, and at 10,000 people it
 *  is megabytes, so it is not read again with every board. */
const ROSTER_POLL_MS = 5 * 60_000;

type LeaderboardProps = {
  contestUid: string;
  problemLabels: string[];
  live: boolean;
  contestTitle?: string;
  /** Every submission in the contest, null until it is known. */
  submissionTotal?: number | null;
};

export function LeaderboardPanel(props: LeaderboardProps) {
  return <LeaderboardContent key={props.contestUid} {...props} />;
}

function LeaderboardContent({
  contestUid,
  problemLabels,
  live,
  contestTitle,
  submissionTotal = null,
}: {
  contestUid: string;
  /** In contest order, so columns match the problems tab rather than sorting
   *  themselves alphabetically and putting K before B. */
  problemLabels: string[];
  /** Polls only while there is something to poll for. */
  live: boolean;
  /** Heads the presentation; without it the overlay shows no kicker. */
  contestTitle?: string;
  submissionTotal?: number | null;
}) {
  const [presenting, setPresenting] = useState(false);
  // Presenting keeps reading after the bell: the last timings land then.
  const polling = live || presenting;
  const {
    entered: confirmed,
    loaded: entryLoaded,
    complete: entryComplete,
    cut: entryCut,
    error: entryError,
    refresh: refreshEntry,
  } = useOrgSessions(contestUid, polling);
  const {
    data: board,
    error,
    refreshing: boardRefreshing,
    load: loadBoard,
    open: openBoard,
  } = useContestRead<Scoreboard>("scoreboard");
  const {
    data: top,
    error: topError,
    load: loadTop,
  } = useContestRead<Scoreboard>("scoreboardTop");
  const {
    data: roster,
    refreshing: rosterRefreshing,
    load: loadRoster,
    open: openRoster,
  } = useContestRead<
    { user_uid: string; college?: string; device_os?: string }[]
  >("participants");
  const refreshing = boardRefreshing || rosterRefreshing;
  // Opened over the contest instead of navigating away: /org/participants
  // belongs to the Students section, so Back from there abandons the contest.
  const [openParticipant, setOpenParticipant] = useState<string | null>(null);
  const [filter, setFilter] = useState<PeopleFilter>(NO_FILTER);
  // A team contest's scoreboard is the team table; the individual one is
  // still wanted, so this picks between them rather than replacing either.
  const teamRoster = useTeamRoster(contestUid);
  const [mode, setMode] = useState<"individual" | "teams">("individual");
  // Default to teams exactly once, when we learn there are any: flipping on
  // every poll would fight an organizer who deliberately chose individuals.
  const [modePicked, setModePicked] = useState(false);
  useEffect(() => {
    if (!modePicked && teamRoster.loaded && teamRoster.any) {
      setMode("teams");
      setModePicked(true);
    }
  }, [modePicked, teamRoster.loaded, teamRoster.any]);
  // The standings carry scores, not people. College and OS live on the
  // roster, so they are fetched alongside and joined by uid -- without them
  // the two tabs would offer different filters over the same candidates.
  const people = useMemo(
    () =>
      new Map(
        (roster ?? []).map((row) => [
          row.user_uid,
          { college: row.college ?? "", os: row.device_os ?? "" },
        ]),
      ),
    [roster],
  );
  const entered = useMemo(
    () =>
      entryComplete
        ? confirmed
        : withWorkAsEntry(confirmed, [
            ...(board?.rows ?? []),
            ...(top?.rows ?? []),
          ]),
    [entryComplete, confirmed, board, top],
  );
  // Speedups are ranked over everybody, so a benchmarking round is read whole.
  const large =
    presenting &&
    board !== null &&
    board.scoring_mode !== "bench" &&
    board.rows.length > WHOLE_BOARD_ROWS;
  // An API without pages answers with the whole board and no total.
  const topIsPart = top?.total !== undefined && top.rows.length < top.total;
  const topOnly =
    large &&
    !(topIsPart && presentationNeedsMore(top.rows, entered, entryLoaded));
  const loadStandings = topOnly ? loadTop : loadBoard;
  const load = useCallback(async () => {
    const results = await Promise.all([loadStandings(), loadRoster()]);
    return results.every((result) => result !== false);
  }, [loadStandings, loadRoster]);
  const rosterAt = useRef(0);
  const hasRoster = useRef(false);
  hasRoster.current = roster !== null;
  useEffect(() => {
    void openBoard();
    void openRoster();
    rosterAt.current = Date.now();
  }, [openBoard, openRoster]);
  const poll = useCallback(async () => {
    if (hasRoster.current && Date.now() - rosterAt.current < ROSTER_POLL_MS)
      return loadStandings();
    // Stamped first, so a return to the window during the read still counts.
    rosterAt.current = Date.now();
    const read = await load();
    // A failed read is due again at the next poll.
    if (!read) rosterAt.current = 0;
    return read;
  }, [load, loadStandings]);
  // Coming back to the window reads both. Registered before the poller below,
  // which hears the same event and reads right after.
  useEffect(() => {
    const due = () => {
      rosterAt.current = 0;
    };
    window.addEventListener("focus", due);
    return () => window.removeEventListener("focus", due);
  }, []);
  // Set while only the top is read: the table behind it is then out of date.
  const tableBehind = useRef(false);
  useEffect(() => {
    const catchUp = tableBehind.current && !topOnly;
    tableBehind.current = topOnly;
    return startOrgPolling(
      poll,
      presenting ? PRESENT_POLL_MS : polling ? POLL_MS : null,
      { immediate: presenting || catchUp },
    );
  }, [poll, polling, presenting, topOnly]);

  const grouped = useMemo(
    () => groupLeaderboardByEntry(board?.rows ?? [], entered),
    [board, entered],
  );

  /**
   * Standing among the people who actually sat the contest.
   *
   * The API ranks every name on the roster, all 1321 of them, and this board
   * then moves the entrants to the top. Printing the API's rank down a list
   * that has been reordered reads as broken numbering: 72, 74, 88, 91, where
   * the missing numbers are entrants lifted above. Nobody can tell that from
   * a mis-sort.
   *
   * So the number is recomputed over the entrants, in the order the board
   * already has them, which is score order. Someone who never entered has no
   * standing to show and gets none. Computed from `grouped` rather than the
   * filtered rows, so searching for one person still shows their real
   * position instead of "1".
   *
   * ICPC and IOI are the exception: there the API's rank is the official one,
   * with shared ranks, and it is shown as sent. Anyone with work on the board
   * keeps it whatever the entry list says, so no rank goes missing.
   *
   * An API that numbers its rows 1, 2, 3 shares no rank even between equals.
   * Its numbers are only the row order, so there the entrants are counted here.
   */
  const shared = useMemo(() => sharedRanks(board?.rows ?? []), [board]);
  const apiRanks = useMemo(
    () => showsApiRanks(board?.scoring_mode, board?.rows ?? []),
    [board],
  );
  const standing = useMemo(() => {
    const places = new Map<string, string | number>();
    if (apiRanks) {
      for (const { row, entered: hasEntered } of grouped)
        if (hasEntered || !entryLoaded || row.score > 0 || row.solved > 0)
          places.set(row.user_uid, rankText(row.rank, shared));
      return places;
    }
    let place = 0;
    for (const { row, entered: hasEntered } of grouped) {
      if (!hasEntered) continue;
      place += 1;
      places.set(row.user_uid, place);
    }
    return places;
  }, [grouped, apiRanks, shared, entryLoaded]);
  const osOptions = useMemo(
    () => optionsFrom([...people.values()], (entry) => entry.os),
    [people],
  );
  const collegeOptions = useMemo(
    () => optionsFrom([...people.values()], (entry) => entry.college),
    [people],
  );

  const rows = useMemo(
    () =>
      applyPeopleFilter(grouped, filter, {
        fields: ({ row }) => [row.display_name, row.username],
        os: ({ row }) => people.get(row.user_uid)?.os ?? "",
        college: ({ row }) => people.get(row.user_uid)?.college ?? "",
      }),
    [grouped, filter, people],
  );
  const paged = usePagedRows(rows, JSON.stringify(filter));

  if (board === null && error) {
    return (
      <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {error}{" "}
        <button
          type="button"
          disabled={refreshing}
          className="underline"
          onClick={() => {
            void load();
            void refreshEntry().catch(() => {});
          }}
        >
          Retry
        </button>
      </p>
    );
  }
  if (board === null) {
    return <SkeletonTable rows={8} />;
  }

  const bench = board.scoring_mode === "bench";
  const totals = totalColumns(board.scoring_mode);
  // The whole board stands in until the first top arrives.
  const onScreen =
    topOnly &&
    top &&
    Date.parse(top.generated_at) >= Date.parse(board.generated_at)
      ? top
      : board;
  const partOnScreen = onScreen === top && topIsPart;

  return (
    <div>
      <ParticipantModal
        handle={openParticipant}
        onClose={() => setOpenParticipant(null)}
      />
      {presenting && (
        <LeaderboardPresent
          rows={onScreen.rows}
          lastRank={partOnScreen ? onScreen.last_rank : undefined}
          roomRows={partOnScreen ? board.rows : onScreen.rows}
          submissions={partOnScreen ? submissionTotal : undefined}
          entered={entered}
          entryLoaded={entryLoaded}
          entryComplete={entryComplete}
          people={people}
          scoringMode={onScreen.scoring_mode}
          problemLabels={problemLabels}
          frozen={onScreen.frozen}
          updatedAt={onScreen.generated_at}
          stale={Boolean(topOnly ? topError : error)}
          contestTitle={contestTitle}
          onClose={() => setPresenting(false)}
        />
      )}
      {mode === "individual" && (
        <PeopleFilters
          value={filter}
          onChange={setFilter}
          osOptions={osOptions}
          collegeOptions={collegeOptions}
          showing={rows.length}
          total={grouped.length}
        />
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {teamRoster.any && (
          <div
            role="group"
            aria-label="Scoreboard view"
            className="inline-flex rounded-lg border border-slate-300 p-0.5"
          >
            {(["teams", "individual"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => {
                  setMode(value);
                  setModePicked(true);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  mode === value
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {value === "teams" ? "Teams" : "Individuals"}
              </button>
            ))}
          </div>
        )}
        {board.frozen && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800">
            <Lock className="h-3.5 w-3.5" />
            Frozen for everyone else — you are seeing it live
          </span>
        )}

        <button
          type="button"
          onClick={() => {
            void load();
            void refreshEntry().catch(() => {});
          }}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs text-slate-500 hover:text-slate-900"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
        <a
          href={`/api/org/contests/${contestUid}/export?kind=standings`}
          download
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 transition hover:border-slate-900"
        >
          <Download className="h-4 w-4" />
          Export standings
        </a>
        {/* Individuals only: the overlay shows people, never team standings. */}
        {mode === "individual" && (
          <button
            id={PRESENT_BUTTON_ID}
            type="button"
            title="Show the top 10 of the live board full screen"
            onClick={() => {
              requestPresentationFullscreen();
              setPresenting(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 transition hover:border-slate-900"
          >
            <Presentation className="h-4 w-4" />
            Present
          </button>
        )}
      </div>

      {mode === "teams" ? (
        <TeamStandings
          contestUid={contestUid}
          live={live}
          onOpenParticipant={setOpenParticipant}
        />
      ) : (
        <>
          {error && (
            <p className="mb-3 text-xs text-amber-700">
              {error} Showing the last board.
            </p>
          )}

          <p role="status" className="mb-3 text-xs text-slate-500">
            {apiRanks
              ? "Green names have entered this contest and appear first. Ranks are the contest's own; = marks a rank that candidates share. The rest are on the roster but never sat it, so they are listed without a rank."
              : "Green names have entered this contest and appear first, numbered by their standing among them. The rest are on the roster but never sat it, so they are listed without a position."}
            {entryCut &&
              ` ${entryCut}, so anyone with a judged attempt is counted as entered too.`}
            {!entryLoaded && !entryError && " Checking entry status…"}
            {entryError && (
              <>
                {" "}
                {entryError}{" "}
                {entryLoaded
                  ? "Showing last confirmed entries."
                  : "Entry is unconfirmed; showing scoring order."}{" "}
                Use Refresh to retry.
              </>
            )}
          </p>

          {board.rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
              No leaderboard entries yet.
            </p>
          ) : rows.length === 0 ? (
            /* Said separately from "no entries": one means the contest has not
           started and the other means you filtered everyone out, and reading
           the first when you meant the second wastes real time. */
            <p className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
              Nobody matches that. {board.rows.length} candidates are on the
              board.
            </p>
          ) : (
            <>
            <RowPager
              paged={paged}
              label="Leaderboard"
              note="Search covers every page."
            />
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th
                      className="w-14 px-4 py-2.5 text-right"
                      title="Scoring rank; entrants are grouped first"
                    >
                      Rank
                    </th>
                    <th className="px-4 py-2.5">Candidate</th>
                    {bench ? (
                      <th
                        className="px-3 py-2.5 text-right"
                        title="Times faster than the starter, averaged across the problems"
                      >
                        Avg speedup
                      </th>
                    ) : (
                      totals.map((column) => (
                        <th
                          key={column.key}
                          className="px-3 py-2.5 text-right"
                          title={column.title}
                        >
                          {column.label}
                        </th>
                      ))
                    )}
                    {problemLabels.map((label) => (
                      <th key={label} className="px-3 py-2.5 text-center">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paged.shown.map(({ row, entered: hasEntered }) => (
                    <tr key={row.user_uid} className="hover:bg-slate-50">
                      <td className="px-4 py-2 text-right font-medium tabular-nums text-slate-500">
                        {standing.get(row.user_uid) ?? ""}
                      </td>
                      <td className="px-4 py-2">
                        <button
                          type="button"
                          onClick={() => setOpenParticipant(row.username)}
                          className={`text-left font-medium hover:underline ${hasEntered ? "text-emerald-700" : "text-slate-900"}`}
                        >
                          {row.display_name}
                          {hasEntered && (
                            <span className="sr-only">
                              {" "}
                              — Entered this contest
                            </span>
                          )}
                        </button>
                        <span className="ml-2 font-mono text-xs text-slate-400">
                          {row.username}
                        </span>
                      </td>
                      {bench ? (
                        <td className="px-3 py-2 text-right tabular-nums font-medium">
                          {row.speedup != null ? formatSpeedup(row.speedup) : "–"}
                        </td>
                      ) : (
                        totals.map((column) => (
                          <td
                            key={column.key}
                            className={`px-3 py-2 text-right tabular-nums ${column.className ?? ""}`}
                          >
                            {row[column.key]}
                          </td>
                        ))
                      )}
                      {problemLabels.map((label) => (
                        <td key={label} className="px-3 py-2 text-center">
                          {bench ? (
                            <BenchCell cell={row.cells[label]} />
                          ) : (
                            <ProblemCell
                              cell={row.cells[label]}
                              ioi={board.scoring_mode === "ioi"}
                            />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <RowPager paged={paged} label="Leaderboard, below the table" />
            </>
          )}

          <p className="mt-3 text-xs text-slate-400">
            Updated {new Date(board.generated_at).toLocaleTimeString()}
            {live && ", refreshing about every 20 seconds while visible"}
          </p>
        </>
      )}
    </div>
  );
}

type TotalColumn = {
  key: "solved" | "score" | "penalty";
  label: string;
  title?: string;
  className?: string;
};

/** The totals in the order the format ranks by. In ICPC the points come last
 *  and muted, because they decide nothing there. */
function totalColumns(scoringMode: string | undefined): TotalColumn[] {
  if (scoringMode === "icpc")
    return [
      { key: "solved", label: "Solved", className: "font-medium" },
      { key: "penalty", label: "Penalty" },
      {
        key: "score",
        label: "Points (unranked)",
        title: "ICPC ranks by problems solved, then penalty. Points do not count.",
        className: "text-slate-400",
      },
    ];
  if (scoringMode === "ioi")
    return [
      { key: "score", label: "Score", className: "font-medium" },
      {
        key: "penalty",
        label: "Reached (min)",
        title:
          "Minutes into the contest when the current total was reached. The earlier one ranks higher on a tie.",
        className: "text-slate-500",
      },
      { key: "solved", label: "Solved", title: "Problems with full marks" },
    ];
  return [
    { key: "solved", label: "Solved" },
    { key: "score", label: "Score", className: "font-medium" },
    { key: "penalty", label: "Penalty", className: "text-slate-500" },
  ];
}

/** Best speedup on one problem, with the time behind it. */
function BenchCell({ cell }: { cell: Cell | undefined }) {
  if (cell?.speedup == null) {
    if (cell?.timing) return <span className="text-xs text-slate-400">timing…</span>;
    if (cell?.attempts)
      return (
        <span className="text-xs text-slate-400">
          {cell.attempts} {cell.attempts === 1 ? "try" : "tries"}
        </span>
      );
    return <span className="text-slate-300">·</span>;
  }
  return (
    <span className="inline-flex flex-col leading-tight">
      <span className="font-medium tabular-nums text-emerald-700">
        {formatSpeedup(cell.speedup)}
      </span>
      <span className="text-[11px] text-slate-400 tabular-nums">
        {cell.median_ns != null && `${Math.round(cell.median_ns / 1e6)} ms`}
        {cell.timing && " · timing"}
      </span>
    </span>
  );
}

/**
 * One candidate on one problem.
 *
 * Solved shows the minute it landed, because when somebody solved a problem
 * is most of what a standings cell is for. Attempts without a solve show the
 * count, so a row of 7s on one column says the problem is wrong long before
 * anybody files a complaint.
 */
function ProblemCell({ cell, ioi = false }: { cell: Cell | undefined; ioi?: boolean }) {
  if (!cell || (cell.attempts === 0 && !cell.solved)) {
    return <span className="text-slate-300">·</span>;
  }
  if (ioi) {
    // IOI: the points are the result; attempts are context.
    return (
      <span className="inline-flex flex-col leading-tight">
        <span
          className={`font-medium tabular-nums ${
            cell.solved ? "text-emerald-700" : (cell.score ?? 0) > 0 ? "text-amber-700" : "text-red-600"
          }`}
        >
          {cell.score ?? 0}
        </span>
        <span className="text-[11px] text-slate-400 tabular-nums">
          {cell.attempts} {cell.attempts === 1 ? "try" : "tries"}
        </span>
      </span>
    );
  }
  if (cell.solved) {
    return (
      <span className="inline-flex flex-col leading-tight">
        <span className="font-medium text-emerald-700">
          +{cell.attempts > 1 ? cell.attempts - 1 : ""}
        </span>
        {cell.solved_at_minutes !== null && (
          <span className="text-[11px] text-slate-400 tabular-nums">
            {cell.solved_at_minutes}m
          </span>
        )}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col leading-tight">
      <span className="font-medium text-red-600">−{cell.attempts}</span>
      {cell.partial > 0 && (
        <span className="text-[11px] text-slate-400 tabular-nums">
          {Math.round(cell.partial * 100)}%
        </span>
      )}
    </span>
  );
}
