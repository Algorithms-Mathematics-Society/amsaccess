/** Shared types for the organization side.
 *
 * These mirror ams-api's wire schemas. Keeping them in one file means a
 * backend field rename breaks the build rather than silently rendering
 * `undefined`.
 */

export type ProblemVersion = {
  uid: string;
  version: number;
  time_limit_ms: number;
  memory_limit_mb: number;
  notes: string;
  has_package: boolean;
  created_at: string;
  /** "cxxprobe" for a .cxxpkg, "cp" for a Polygon package judged by cp-judge. */
  judge_kind?: "cxxprobe" | "cp" | string;
  /** cp only. Contestants can submit only once this is "ready". */
  build_status?: CpBuildStatus | null;
  build_report?: CpBuildReport | null;
  cp?: CpInfo | null;
};

export type CpBuildStatus = "pending" | "building" | "ready" | "failed" | string;

export type CpSubtask = {
  name: string;
  points: number | null;
  tests: number[] | number;
  dependencies?: string[];
  policy?: string;
};

export type CpInfo = {
  interactive: boolean;
  input_file: string;
  output_file: string;
  test_count: number;
  sample_count: number;
  subtasks: CpSubtask[];
  max_score: number;
  time_limit_ms: number;
  memory_limit_mb: number;
};

export type CpSolutionCheck = {
  name: string;
  tag: string;
  language: string;
  verdict: string;
  expected?: string[];
  ok: boolean | null;
  failed_test?: number | null;
  max_time_ms?: number;
  max_memory_kb?: number;
  score?: number;
  max_score?: number;
  note?: string;
};

export type CpBuildReport = {
  ok: boolean;
  errors: string[];
  warnings: string[];
  tests?: number;
  samples?: number;
  interactive?: boolean;
  answers_generated?: number;
  max_score?: number;
  solutions?: CpSolutionCheck[];
  duration_s?: number;
};

/** Languages a Polygon (cp) problem can be solved in. Mirrors ams-api. */
export const CP_LANGUAGES: { id: string; name: string; note?: string }[] = [
  { id: "cpp17", name: "C++17 (GCC 13)" },
  { id: "cpp20", name: "C++20 (GCC 13)" },
  { id: "cpp23", name: "C++23 (GCC 13)" },
  { id: "c", name: "C17 (GCC 13)" },
  { id: "python3", name: "Python 3.12", note: "3x time limit" },
  { id: "pypy3", name: "PyPy 3.9", note: "2x time limit" },
  { id: "java21", name: "Java 21", note: "1.5x time limit" },
];

export type ScoringMode = "ams" | "icpc" | "ioi";

export const SCORING_MODES: { id: ScoringMode; name: string; blurb: string }[] = [
  {
    id: "ams",
    name: "AMS classic",
    blurb: "Weighted score, then solved, then partial credit, then penalty.",
  },
  {
    id: "icpc",
    name: "ICPC",
    blurb: "Solved count, then penalty time. A wrong attempt adds penalty minutes.",
  },
  {
    id: "ioi",
    name: "IOI",
    blurb: "Subtask points; each problem keeps its best submission. Ties go to whoever got there first.",
  },
];

/** A person in the directory — one row however many contests they enter. */
export type Student = {
  uid: string;
  display_name: string;
  username: string;
  status: string;
  college: string;
  branch: string;
  graduation_year: number | null;
  linkedin_url: string;
  github_url: string;
  resume_url: string;
  has_resume_file: boolean;
  contact_email: string;
  phone: string;
  location: string;
  external_ref: string;
  notes: string;
  contests_entered: number;
  /** The address credentials are sent to — `users.email`, not the profile's
   *  `contact_email`. The two can differ, and only this one is mailed. */
  email?: string;
  mailable?: boolean;
  /** Which contests, not just how many. */
  contests?: {
    uid: string;
    title: string;
    starts_at: string;
    status: string;
    is_practice: boolean;
  }[];
  problems_solved: number;
};

export type Topic = { slug: string; label: string };
export type TopicGroup = { name: string; topics: Topic[] };

export type Problem = {
  uid: string;
  title: string;
  slug: string;
  visibility: string;
  created_at: string;
  tags: string[];
  versions: ProblemVersion[];
};

export type PackageInspection = {
  problem_name: string;
  time_limit_ms: number;
  memory_limit_mb: number;
  testcase_count: number;
  has_checker: boolean;
  has_validator: boolean;
  has_generator: boolean;
  symbolic_rules: number;
  warnings: string[];
  /** "polygon" when the zip is a Polygon full package. */
  kind?: "cxxpkg" | "polygon" | string;
  interactive?: boolean;
  sample_count?: number;
  subtasks?: CpSubtask[];
  max_score?: number;
  input_file?: string;
  output_file?: string;
  image_count?: number;
};

export type ContestProblem = {
  uid: string;
  label: string;
  position: number;
  score: number;
  title: string;
  time_limit_ms: number;
  memory_limit_mb: number;
  /** The contest's own projection, which is what the room was served.
   *  Older payloads omit it, so both of these stay optional. */
  statement_md?: string;
  samples?: { label?: string; input: string; output: string }[];
  judge_kind?: string;
  build_status?: CpBuildStatus | null;
  interactive?: boolean;
  max_score?: number;
};

export type ContestStatus =
  "draft" | "scheduled" | "running" | "ended" | string;

export type Contest = {
  uid: string;
  title: string;
  slug: string;
  description: string;
  visibility: string;
  status: ContestStatus;
  starts_at: string;
  ends_at: string;
  is_practice: boolean;
  invite_code: string | null;
  problems: ContestProblem[];
  joined: boolean;
  frozen: boolean;
  /** Absent when the API predates it; it still accepts the value. */
  freeze_minutes_before_end?: number;
  verification_window_minutes: number;
  /** Null when nobody has pinned a count and the roster decides. */
  judge_instances: number | null;
  /** Null when no estimate was given, leaving the roster as the only headcount. */
  expected_candidates: number | null;
  scoring_mode?: ScoringMode | string;
  penalty_minutes?: number;
  /** Polygon problems only; null means the platform default set. */
  languages?: string[] | null;
};

export type ContestSubmission = {
  user_uid?: string | null;
  uid: string;
  problem_label: string;
  language: string;
  status: string;
  created_at: string;
  verdict: string | null;
  score: number;
  passed_count: number;
  total_count: number;
  max_runtime_ms: number;
  max_memory_kb: number;
  compile_output: string;
  username: string;
  display_name: string;
};

/** Colours carry meaning here, so they live next to the type they describe. */
export const STATUS_STYLES: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600 border-slate-200",
  scheduled: "bg-sky-50 text-sky-700 border-sky-200",
  running: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ended: "bg-slate-100 text-slate-500 border-slate-200",
  archived: "bg-amber-50 text-amber-700 border-amber-200",
};

export function statusClass(status: string): string {
  return STATUS_STYLES[status] ?? STATUS_STYLES.draft;
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** "in 3 days", "2 hours ago" — a schedule is easier to sanity-check relatively. */
export function relativeWhen(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const deltaMs = then - Date.now();
  const abs = Math.abs(deltaMs);
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [1000 * 60 * 60 * 24, "day"],
    [1000 * 60 * 60, "hour"],
    [1000 * 60, "minute"],
  ];
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [ms, unit] of units) {
    if (abs >= ms) return rtf.format(Math.round(deltaMs / ms), unit);
  }
  return rtf.format(Math.round(deltaMs / 1000), "second");
}
