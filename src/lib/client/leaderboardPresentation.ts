import { formatSpeedup } from "../benchStandings.ts";
import { participantEntered } from "./orgEntry.ts";
import { sharedRanks, showsApiRanks, usesApiRanks } from "./sharedRanks.ts";

/**
 * What the projected leaderboard shows: the top ten of the people who took
 * part, in the scoreboard's own order.
 *
 * The scoreboard ranks the whole roster, so people who never sat the contest
 * are in it and must not hold a place in front of a hall. Once entry status is
 * known, only confirmed entrants count, exactly as in the console table. Until
 * then anyone with work on the board counts too: a scorer must not drop off
 * because a different request is late or failed.
 *
 * A place is earned by a score. Before that everyone is level and the server
 * falls back to username order, which would put somebody "first" for their
 * name, so unearned places stay open.
 *
 * ICPC and IOI show the API's own rank, shared ranks included. Other modes
 * count places over those people, as the console table counts them. Either way
 * the table's search and filters are deliberately not applied.
 */

export const PRESENTATION_LIMIT = 10;

export type PresentationSourceRow = {
  /** The API's rank. Equal numbers are a shared rank in ICPC and IOI. */
  rank?: number;
  user_uid: string;
  username: string;
  display_name?: string | null;
  solved: number;
  penalty: number;
  score: number;
  partial?: number;
  /** Benchmarking rounds: average speedup, null until something is timed. */
  speedup?: number | null;
  cells?: Record<
    string,
    | { attempts: number; speedup?: number | null; timing?: boolean }
    | undefined
  >;
};

export type PresentationColumn = {
  key: string;
  label: string;
};

/** `number` is what moves; `text` is how it reads at any point on the way. */
export type PresentationValue = number | { speedup: number } | string;

export type PresentationRow = {
  uid: string;
  rank: string;
  name: string;
  college: string;
  /** One value per presentation column, in column order. */
  values: PresentationValue[];
};

/** On a page of the board: the rank of its last row, and how many people on the
 *  whole board share it. Absent when the rows are the whole board. */
export type LastRank = { rank: number; sharing: number } | null;

const SCORE: PresentationColumn = { key: "score", label: "Score" };
const SOLVED: PresentationColumn = { key: "solved", label: "Solved" };
const ATTEMPTS: PresentationColumn = { key: "attempts", label: "Attempts" };
const PENALTY: PresentationColumn = { key: "penalty", label: "Penalty" };
/** IOI has no penalty: the API sends the minute the total was reached there. */
const REACHED: PresentationColumn = { key: "penalty", label: "Reached (min)" };

/**
 * The columns that explain the order in each scoring mode. ICPC ranks by
 * solved then penalty, IOI by score then who reached it first. The default mode ranks by
 * weighted score first, so leaving score out could make a correct board look
 * wrong: it keeps all three, as the console table does.
 * Attempts are context in every mode.
 */
export function presentationColumns(
  scoringMode: string | null | undefined,
  problemLabels: readonly string[] = [],
): PresentationColumn[] {
  // Speedup is the whole ranking, and the problems are what explain it.
  if (scoringMode === "bench")
    return [
      { key: "speedup", label: "Average" },
      ...problemLabels.map((label) => ({ key: `problem:${label}`, label })),
    ];
  if (scoringMode === "icpc") return [SOLVED, ATTEMPTS, PENALTY];
  if (scoringMode === "ioi") return [SCORE, ATTEMPTS, REACHED];
  return [SCORE, SOLVED, ATTEMPTS, PENALTY];
}

/** Judged attempts. The server stops counting a problem once it is solved. */
function attemptsOf(row: PresentationSourceRow): number {
  return Object.values(row.cells ?? {}).reduce(
    (sum, cell) => sum + (cell?.attempts ?? 0),
    0,
  );
}

const hasScored = (row: PresentationSourceRow) =>
  row.speedup !== undefined
    ? row.speedup !== null
    : row.score > 0 || row.solved > 0;

export function presentationText(value: PresentationValue): string {
  return typeof value === "object" ? formatSpeedup(value.speedup) : String(value);
}

function valueOf(row: PresentationSourceRow, key: string): PresentationValue {
  if (key === "attempts") return attemptsOf(row);
  if (key === "score") return row.score;
  if (key === "solved") return row.solved;
  if (key === "penalty") return row.penalty;
  if (key === "speedup") return { speedup: row.speedup ?? 1 };
  const cell = row.cells?.[key.slice("problem:".length)];
  if (cell?.speedup != null) return { speedup: cell.speedup };
  return cell?.timing ? "timing" : "–";
}

export type PresentationRoom = {
  started: number;
  tried: number;
  scored: number;
  attempts: number;
};

/** Everyone taking part, for the dots: scored, tried, or only started. */
export function presentationRoom(
  rows: readonly PresentationSourceRow[],
  entered: Set<string>,
  entryLoaded: boolean,
): PresentationRoom {
  const room = { started: 0, tried: 0, scored: 0, attempts: 0 };
  for (const row of rows) {
    if (!tookPart(row, entered, entryLoaded)) continue;
    const attempts = attemptsOf(row);
    room.started += 1;
    room.attempts += attempts;
    if (hasScored(row)) room.scored += 1;
    else if (attempts > 0) room.tried += 1;
  }
  return room;
}

function tookPart(
  row: PresentationSourceRow,
  entered: Set<string>,
  entryLoaded: boolean,
): boolean {
  const confirmed = participantEntered(entered, {
    user_uid: row.user_uid,
    login_id: row.username,
  });
  if (confirmed || entryLoaded) return confirmed;
  return (
    hasScored(row) || (row.partial ?? 0) > 0 || attemptsOf(row) > 0
  );
}

/** How many placed people hold `rank`, including those past the end of a page. */
function sharing(
  rows: readonly PresentationSourceRow[],
  placed: readonly PresentationSourceRow[],
  rank: number | undefined,
  lastRank: LastRank | undefined,
): number {
  const at = (list: readonly PresentationSourceRow[]) =>
    list.filter((row) => row.rank === rank).length;
  if (rank === undefined || lastRank?.rank !== rank) return at(placed);
  return lastRank.sharing - (at(rows) - at(placed));
}

/** A page is too short when it ran out of rows before ten places were filled
 *  and people with a score may follow. */
export function presentationNeedsMore(
  rows: readonly PresentationSourceRow[],
  entered: Set<string>,
  entryLoaded: boolean,
): boolean {
  const last = rows.at(-1);
  return (
    last !== undefined &&
    hasScored(last) &&
    rows.filter((row) => tookPart(row, entered, entryLoaded) && hasScored(row))
      .length < PRESENTATION_LIMIT
  );
}

export function presentationRows(
  rows: readonly PresentationSourceRow[],
  entered: Set<string>,
  people: ReadonlyMap<string, { college?: string }>,
  scoringMode: string | null | undefined,
  entryLoaded: boolean,
  problemLabels: readonly string[] = [],
  lastRank?: LastRank,
): PresentationRow[] {
  const columns = presentationColumns(scoringMode, problemLabels);
  const placed = rows.filter(
    (row) => tookPart(row, entered, entryLoaded) && hasScored(row),
  );
  // Only an API that shares ranks sends pages, whether or not this one has a tie.
  const apiRanks =
    showsApiRanks(scoringMode, rows) ||
    (lastRank !== undefined && usesApiRanks(scoringMode));
  const shared = apiRanks ? sharedRanks(placed) : new Set<number>();
  if (lastRank && sharing(rows, placed, lastRank.rank, lastRank) > 1)
    shared.add(lastRank.rank);
  return placed
    .slice(0, PRESENTATION_LIMIT)
    .map((row, index) => ({
      uid: row.user_uid,
      rank: apiRanks
        ? `${shared.has(row.rank ?? 0) ? "=" : ""}${String(row.rank ?? index + 1).padStart(2, "0")}`
        : String(index + 1).padStart(2, "0"),
      name: row.display_name?.trim() || row.username,
      college: people.get(row.user_uid)?.college?.trim() ?? "",
      values: columns.map(({ key }) => valueOf(row, key)),
    }));
}

/** What the order means, and who the cut at ten left out of a shared rank. */
export function presentationBasis(
  rows: readonly PresentationSourceRow[],
  entered: Set<string>,
  scoringMode: string | null | undefined,
  entryLoaded: boolean,
  lastRank?: LastRank,
): string {
  if (scoringMode === "bench")
    return "Times faster than the starter code, averaged across the problems";
  if (!usesApiRanks(scoringMode)) return "";
  const placed = rows.filter(
    (row) => tookPart(row, entered, entryLoaded) && hasScored(row),
  );
  const shown = placed.slice(0, PRESENTATION_LIMIT);
  const last = shown.at(-1)?.rank;
  const shared = sharedRanks(placed);
  const tied = sharing(rows, placed, last, lastRank);
  if (last !== undefined && tied > 1) shared.add(last);
  const cut =
    last === undefined
      ? 0
      : tied - shown.filter((row) => row.rank === last).length;
  return [
    scoringMode === "icpc"
      ? "Ranked by problems solved, then penalty"
      : "Ranked by total score, then who reached it first",
    shown.some((row) => row.rank !== undefined && shared.has(row.rank)) &&
      "= marks a shared rank",
    cut > 0 && `${cut} more at rank ${last}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
