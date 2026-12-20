import { formatSpeedup } from "../benchStandings.ts";
import { participantEntered } from "./orgEntry.ts";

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
 * Places are counted over those people, as the console table counts them, and
 * the table's search and filters are deliberately not applied.
 */

export const PRESENTATION_LIMIT = 10;

export type PresentationSourceRow = {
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

const SCORE: PresentationColumn = { key: "score", label: "Score" };
const SOLVED: PresentationColumn = { key: "solved", label: "Solved" };
const ATTEMPTS: PresentationColumn = { key: "attempts", label: "Attempts" };
const PENALTY: PresentationColumn = { key: "penalty", label: "Penalty" };

/**
 * The columns that explain the order in each scoring mode. ICPC ranks by
 * solved then penalty, IOI by score then penalty. The default mode ranks by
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
  if (scoringMode === "ioi") return [SCORE, ATTEMPTS, PENALTY];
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

export function presentationRows(
  rows: readonly PresentationSourceRow[],
  entered: Set<string>,
  people: ReadonlyMap<string, { college?: string }>,
  scoringMode: string | null | undefined,
  entryLoaded: boolean,
  problemLabels: readonly string[] = [],
): PresentationRow[] {
  const columns = presentationColumns(scoringMode, problemLabels);
  return rows
    .filter((row) => tookPart(row, entered, entryLoaded) && hasScored(row))
    .slice(0, PRESENTATION_LIMIT)
    .map((row, index) => ({
      uid: row.user_uid,
      rank: String(index + 1).padStart(2, "0"),
      name: row.display_name?.trim() || row.username,
      college: people.get(row.user_uid)?.college?.trim() ?? "",
      values: columns.map(({ key }) => valueOf(row, key)),
    }));
}
