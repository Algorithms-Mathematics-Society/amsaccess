/**
 * ICPC and IOI ranks come from the API and are shown exactly as sent. Two rows
 * with the same rank are a real tie, so the number is marked rather than
 * replaced with a running count.
 */
type Ranked = { rank?: number };

export function usesApiRanks(scoringMode: string | null | undefined): boolean {
  return scoringMode === "icpc" || scoringMode === "ioi";
}

export function sharedRanks(rows: readonly Ranked[]): Set<number> {
  const seen = new Set<number>();
  const shared = new Set<number>();
  for (const { rank } of rows) {
    if (rank === undefined) continue;
    if (seen.has(rank)) shared.add(rank);
    seen.add(rank);
  }
  return shared;
}

/**
 * Whether the API's ranks are shown. An API that never shares a rank only
 * counts its rows, also those of people a board leaves out, so there the
 * entrants are counted instead. The table and the projector both ask here.
 */
export function showsApiRanks(
  scoringMode: string | null | undefined,
  rows: readonly Ranked[],
): boolean {
  return usesApiRanks(scoringMode) && sharedRanks(rows).size > 0;
}

export function rankText(
  rank: number | undefined,
  shared: ReadonlySet<number>,
): string {
  if (rank === undefined) return "";
  return shared.has(rank) ? `=${rank}` : String(rank);
}
