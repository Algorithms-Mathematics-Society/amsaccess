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
  cells?: Record<string, { attempts: number } | undefined>;
};

export type PresentationColumn = {
  key: "score" | "solved" | "penalty";
  label: string;
};

export type PresentationRow = {
  uid: string;
  rank: string;
  name: string;
  college: string;
  /** One value per presentation column, in column order. */
  values: number[];
};

const SCORE: PresentationColumn = { key: "score", label: "Score" };
const SOLVED: PresentationColumn = { key: "solved", label: "Solved" };
const PENALTY: PresentationColumn = { key: "penalty", label: "Penalty" };

/**
 * The columns that explain the order in each scoring mode. ICPC ranks by
 * solved then penalty, IOI by score then penalty. The default mode ranks by
 * weighted score first, so leaving score out could make a correct board look
 * wrong: it keeps all three, as the console table does.
 */
export function presentationColumns(
  scoringMode: string | null | undefined,
): PresentationColumn[] {
  if (scoringMode === "icpc") return [SOLVED, PENALTY];
  if (scoringMode === "ioi") return [SCORE, PENALTY];
  return [SCORE, SOLVED, PENALTY];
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
    row.score > 0 ||
    row.solved > 0 ||
    (row.partial ?? 0) > 0 ||
    Object.values(row.cells ?? {}).some((cell) => (cell?.attempts ?? 0) > 0)
  );
}

export function presentationRows(
  rows: readonly PresentationSourceRow[],
  entered: Set<string>,
  people: ReadonlyMap<string, { college?: string }>,
  scoringMode: string | null | undefined,
  entryLoaded: boolean,
): PresentationRow[] {
  const columns = presentationColumns(scoringMode);
  return rows
    .filter((row) => tookPart(row, entered, entryLoaded))
    .slice(0, PRESENTATION_LIMIT)
    .map((row, index) => ({
      uid: row.user_uid,
      rank: String(index + 1).padStart(2, "0"),
      name: row.display_name?.trim() || row.username,
      college: people.get(row.user_uid)?.college?.trim() ?? "",
      values: columns.map((column) => row[column.key]),
    }));
}
