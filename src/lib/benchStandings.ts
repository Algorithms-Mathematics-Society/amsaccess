/**
 * Standings for a benchmarking round (`scoring_mode: "bench"`).
 *
 * Everyone there can have four accepted solutions, so solved, score and
 * penalty separate nobody. What contestants were told is "ranked on how many
 * times faster you made it, averaged across the problems", and that is the
 * order here: each person's best timed submission per problem, as a multiple
 * of the starter's time, averaged over every problem in the round.
 *
 * A problem with nothing timed counts as 1x: they still have the starter. So
 * does one made slower, or submitting would cost more than not submitting.
 */

export type BenchRunRow = {
  user_uid: string | null;
  problem_label: string | null;
  is_baseline: boolean;
  status: string;
  superseded?: boolean;
  speedup: number | null;
  median_ns: number | null;
  fallbacks?: Record<string, unknown> | null;
  completed_at?: string | null;
};

type BenchCell = { attempts: number };
type BenchRow = {
  rank: number;
  user_uid: string;
  username: string;
  cells: Record<string, BenchCell>;
};

export type BenchCellResult = {
  /** Best so far, as a multiple of the starter. Null until one is timed. */
  speedup: number | null;
  median_ns: number | null;
  /** A measurement is queued or running. */
  timing: boolean;
};

type Best = { speedup: number; median_ns: number | null; at: string };

export function rankBySpeedup<R extends BenchRow>(
  rows: readonly R[],
  runs: readonly BenchRunRow[],
) {
  const lanes = new Map<
    string,
    { best: Best | null; timing: boolean; count: number }
  >();
  for (const run of runs) {
    if (run.is_baseline || !run.user_uid || !run.problem_label) continue;
    const key = `${run.user_uid} ${run.problem_label}`;
    const lane = lanes.get(key) ?? { best: null, timing: false, count: 0 };
    lanes.set(key, lane);
    lane.count += 1;
    if (run.status === "waiting" || run.status === "queued") lane.timing = true;
    if (
      run.status !== "ok" ||
      run.speedup === null ||
      !(run.speedup > 0) ||
      Object.keys(run.fallbacks ?? {}).length > 0
    )
      continue;
    const at = run.completed_at ?? "";
    if (
      !lane.best ||
      run.speedup > lane.best.speedup ||
      (run.speedup === lane.best.speedup && at < lane.best.at)
    )
      lane.best = { speedup: run.speedup, median_ns: run.median_ns, at };
  }

  return rows
    .map((row) => {
      const labels = Object.keys(row.cells);
      let total = 0;
      let timed = 0;
      let reachedAt = "";
      const cells = Object.fromEntries(
        labels.map((label) => {
          const lane = lanes.get(`${row.user_uid} ${label}`);
          const best = lane?.best ?? null;
          total += Math.max(best?.speedup ?? 1, 1);
          if (best) {
            timed += 1;
            if (best.at > reachedAt) reachedAt = best.at;
          }
          const cell = row.cells[label];
          return [
            label,
            {
              ...cell,
              // The scoreboard stops counting at the first accept; here the
              // submissions after it are the round.
              attempts: cell.attempts + Math.max((lane?.count ?? 0) - 1, 0),
              speedup: best?.speedup ?? null,
              median_ns: best?.median_ns ?? null,
              timing: lane?.timing ?? false,
            },
          ];
        }),
      );
      return {
        row: {
          ...row,
          cells: cells as Record<string, R["cells"][string] & BenchCellResult>,
          speedup: timed > 0 ? total / labels.length : null,
        },
        reachedAt,
      };
    })
    .sort(
      (a, b) =>
        (b.row.speedup ?? 0) - (a.row.speedup ?? 0) ||
        // Level: whoever got there first. Then a fixed order, so equal rows
        // never swap between reads.
        a.reachedAt.localeCompare(b.reachedAt) ||
        a.row.username.localeCompare(b.row.username),
    )
    .map(({ row }, index) => ({ ...row, rank: index + 1 }));
}

/** 12.4×, and 112× once the decimal stops meaning anything. */
export function formatSpeedup(value: number): string {
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)}×`;
}
