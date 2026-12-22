/** The PATCH bodies an edit needs, in the order they should be sent. */
type Item = { uid: string; label: string; score: number; position: number };

export type ProblemEdit = {
  label: string;
  score: number;
  /** Index in the contest's order, from 0. */
  index: number;
  /** Undefined leaves the limit alone; 0 returns it to the package's own. */
  timeLimitMs?: number;
  memoryLimitMb?: number;
};

export type ProblemPatch = { uid: string; body: Record<string, string | number> };

export function problemPatches(
  problems: readonly Item[],
  uid: string,
  edit: ProblemEdit,
): ProblemPatch[] {
  const from = problems.findIndex((p) => p.uid === uid);
  if (from < 0) return [];
  const order = [...problems];
  const [target] = order.splice(from, 1);
  order.splice(edit.index, 0, target);

  const own: ProblemPatch["body"] = {};
  if (edit.label !== target.label) own.label = edit.label;
  if (edit.score !== target.score) own.score = edit.score;
  if (edit.timeLimitMs !== undefined) own.custom_time_limit_ms = edit.timeLimitMs;
  if (edit.memoryLimitMb !== undefined)
    own.custom_memory_limit_mb = edit.memoryLimitMb;

  const patches: ProblemPatch[] = [];
  // The problem being edited goes first: a refused label stops the edit before
  // any other problem has moved.
  if (from !== edit.index && target.position !== edit.index)
    own.position = edit.index;
  if (Object.keys(own).length) patches.push({ uid, body: own });
  if (from !== edit.index)
    order.forEach((problem, index) => {
      if (problem.uid !== uid && problem.position !== index)
        patches.push({ uid: problem.uid, body: { position: index } });
    });
  return patches;
}
