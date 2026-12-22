/**
 * Whether a contest problem has passed verification on the judge.
 *
 * Only Polygon ("cp") versions are verified. A .cxxpkg carries no status, and
 * an API that sends no status at all is not evidence that anything is wrong,
 * so neither blocks a publish.
 */
export type ReadinessFacts = {
  judge_kind?: string;
  build_status?: string | null;
};

export type Readiness = "ready" | "pending" | "building" | "failed";

export function readinessOf(problem: ReadinessFacts): Readiness | null {
  if (problem.judge_kind !== "cp" || problem.build_status === undefined)
    return null;
  const status = problem.build_status;
  return status === "ready" || status === "building" || status === "failed"
    ? status
    : "pending";
}

export function notReady<T extends ReadinessFacts>(problems: readonly T[]): T[] {
  return problems.filter((problem) => {
    const state = readinessOf(problem);
    return state !== null && state !== "ready";
  });
}

export const READINESS_TEXT: Record<Readiness, string> = {
  ready: "verified",
  pending: "waiting for the judge",
  building: "being verified",
  failed: "verification failed",
};
