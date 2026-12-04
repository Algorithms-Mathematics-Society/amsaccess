/** What a team round is waiting for, as one answer.
 *
 * Setting a team round up is five dependent steps, and running one is a
 * different job again — but the organizer console presented all of it as one
 * scroll of numbered fieldsets with the live monitor wedged in the middle.
 * Staff could see every control at once and still not know which one to press,
 * because nothing said what the round was waiting for.
 *
 * So the stages are derived here, once, from the round the server reports:
 * which are done, which is current, what blocks the next one, and the single
 * action that moves the round forward. The components render that; they do not
 * each re-derive it from a different subset of the same four timestamps.
 */

export type StageId = "project" | "settings" | "draw" | "publish" | "benchmark";

export type StageState = "done" | "current" | "blocked" | "todo";

export type RoundFacts = {
  project: { uid: string; name: string } | null;
  parts: { label: string }[];
  team_size: number;
  selection_opens_at: string | null;
  allocation_locks_at: string | null;
  allocation_locked_at: string | null;
  submit_deadline: string | null;
  seeded_at: string | null;
  published_at: string | null;
  benchmark?: { enabled: boolean; input_sha256: string | null };
};

export type Stage = {
  id: StageId;
  title: string;
  /** One line of what this step is for. */
  summary: string;
  state: StageState;
  /** What the round already has for this step, when it has something. */
  detail: string;
  /** Why it cannot be done yet. Empty when it can. */
  blockedBy: string;
};

/** Where the round is once it is live, which is a different axis to setup. */
export type RunPhase =
  | "not-published"
  | "before-lobby"
  | "discussion"
  | "choosing"
  | "locked"
  | "ended";

const ms = (value: string | null) => (value ? Date.parse(value) : NaN);
const at = (value: string | null) =>
  Number.isNaN(ms(value)) ? null : ms(value);

export function runPhase(
  round: RoundFacts | null,
  now: number,
  contestEndsAt: string | null = null,
): RunPhase {
  if (!round?.published_at) return "not-published";
  const ends = at(contestEndsAt);
  if (ends !== null && now >= ends) return "ended";
  if (round.allocation_locked_at) return "locked";
  const locks = at(round.allocation_locks_at);
  if (locks !== null && now >= locks) return "locked";
  const opens = at(round.selection_opens_at);
  if (opens === null) return "choosing";
  if (now < opens) return "before-lobby";
  return "choosing";
}

/** Teams cannot be redrawn once anyone has claimed a part: that is their work. */
export function drawFrozenReason(
  round: RoundFacts | null,
  hasClaims: boolean,
  rosterError: string,
): string {
  if (round?.published_at)
    return "Teams are published. Unpublish first to redraw.";
  if (hasClaims)
    return "A part has already been claimed, so the roster is frozen.";
  if (rosterError)
    return "The roster could not be read, so a redraw is unsafe.";
  return "";
}

export function stages(
  round: RoundFacts | null,
  opts: { hasClaims?: boolean; rosterError?: string; teamCount?: number } = {},
): Stage[] {
  const hasClaims = opts.hasClaims ?? false;
  const rosterError = opts.rosterError ?? "";
  const teamCount = opts.teamCount ?? 0;

  const hasProject = Boolean(round?.project);
  const partCount = round?.parts?.length ?? 0;
  const sized = hasProject && partCount > 0 && partCount === round?.team_size;
  const scheduled = Boolean(round?.selection_opens_at);
  const seeded = Boolean(round?.seeded_at);
  const published = Boolean(round?.published_at);
  const benchmarked = Boolean(round?.benchmark?.input_sha256);
  const frozen = drawFrozenReason(round ?? null, hasClaims, rosterError);

  const list: Stage[] = [
    {
      id: "project",
      title: "Project pack",
      summary: "The problem, cut into one part per team member.",
      state: hasProject ? "done" : "current",
      detail: hasProject
        ? `${round?.project?.name} · ${partCount} ${partCount === 1 ? "part" : "parts"}`
        : "",
      blockedBy: "",
    },
    {
      id: "settings",
      title: "Settings and timeline",
      summary: "Team size, discussion length, and when each phase begins.",
      state: !hasProject ? "blocked" : scheduled && sized ? "done" : "current",
      detail: hasProject
        ? `Team size ${round?.team_size}` +
          (scheduled ? " · lobby time set" : "")
        : "",
      blockedBy: hasProject
        ? ""
        : "Bind a project first; team size follows its part count.",
    },
    {
      id: "draw",
      title: "Draw teams",
      summary: "Rank participants from an earlier contest and group them.",
      state: !sized ? "blocked" : seeded ? "done" : "current",
      detail: seeded
        ? `${teamCount} ${teamCount === 1 ? "team" : "teams"} drawn`
        : "",
      blockedBy: !hasProject
        ? "Bind a project first."
        : !sized
          ? "Team size must equal the project's part count."
          : frozen,
    },
    {
      id: "publish",
      title: "Review and publish",
      summary: "Teams become visible to candidates and the lobby can open.",
      state: !seeded ? "blocked" : published ? "done" : "current",
      detail: published ? "Published" : "",
      blockedBy: seeded ? "" : "Draw the teams first.",
    },
    {
      id: "benchmark",
      title: "Hidden benchmark input",
      summary: "The input the speed ranking is measured on. Optional.",
      state: benchmarked ? "done" : !hasProject ? "blocked" : "todo",
      detail: benchmarked ? "Uploaded" : "Not set — no speed ranking",
      blockedBy: hasProject ? "" : "Bind a project first.",
    },
  ];
  return list;
}

/** The one thing to do next, in the words of the thing to do. */
export function nextAction(all: Stage[], phase: RunPhase): string {
  if (phase === "ended") return "The contest has ended.";
  const current = all.find((s) => s.state === "current");
  if (current) return `Next: ${current.title.toLowerCase()}.`;
  if (phase === "before-lobby")
    return "Ready. The lobby opens at its scheduled time.";
  if (phase === "discussion" || phase === "choosing")
    return "Teams are choosing parts. Lock allocation early if everyone is ready.";
  if (phase === "locked") return "Parts are locked. Watch submissions in Run.";
  const optional = all.find((s) => s.state === "todo");
  return optional
    ? `Optional: ${optional.title.toLowerCase()}.`
    : "Set up and published.";
}
