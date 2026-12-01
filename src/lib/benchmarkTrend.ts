export type TrendRun = {
  team: string;
  revision: number;
  status: string;
  pending_remeasurement?: boolean;
  superseded?: boolean;
  median_ns: number | null;
  iqr_ns?: number | null;
  input_sha256: string | null;
};

export const TREND_LIMIT = 30;

// Mirrors the contestant app's rules; medians on another input are not comparable.
function eligible(r: TrendRun, currentInput: string | null | undefined) {
  return (
    !!currentInput &&
    r.status === "ok" &&
    !r.pending_remeasurement &&
    !r.superseded &&
    r.median_ns !== null &&
    r.input_sha256 === currentInput
  );
}

export function trendTeams(
  runs: TrendRun[],
  currentInput: string | null | undefined,
): string[] {
  return [
    ...new Set(
      runs.filter((r) => eligible(r, currentInput)).map((r) => r.team),
    ),
  ];
}

export function trendPoints(
  runs: TrendRun[],
  team: string,
  currentInput: string | null | undefined,
): TrendRun[] {
  return runs
    .filter((r) => r.team === team && eligible(r, currentInput))
    .sort((a, b) => a.revision - b.revision)
    .slice(-TREND_LIMIT);
}
