/** What the integration column should say, which is not one of two things.
 *
 * `integration_passed` from the API is a *scoring* answer: it is false both
 * for a suite that failed and for one that only passed because the setter's
 * reference code was linked in for a member who never submitted. Those are
 * opposite situations to be in, and the console had one word for them.
 *
 * On 3 Dec every team in the round had at least one absent member, so every
 * team's column read "failing" while the suites were passing 46 of 46. Staff
 * read it as a platform fault and went looking for one; candidates were told
 * their integration had broken when nothing of theirs had.
 *
 * So the four outcomes are named here, once, with the reason attached:
 *
 *   passing            the team's own code, all of it, and it earns the points
 *   not credited       the suite passes, but a part is not the team's work
 *   failing            the suite actually fails, and on which part
 *   nothing submitted  no revision exists yet
 */

export type IntegrationTone = "pass" | "uncredited" | "fail" | "none";

export type IntegrationState = {
  label: string;
  /** One line of why, empty when the label is the whole story. */
  reason: string;
  tone: IntegrationTone;
};

export type IntegrationFacts = {
  integration_passed: boolean;
  integration_verdict: string | null;
  integration_substituted: string[];
  integration_failing_parts: string[];
  integration_tests: { passed: number; total: number } | null;
  revision: number | null;
};

const parts = (labels: string[]) =>
  `part${labels.length === 1 ? "" : "s"} ${labels.join(", ")}`;

export function integrationState(team: IntegrationFacts): IntegrationState {
  const tests = team.integration_tests;
  const counted = tests ? `${tests.passed}/${tests.total} checks` : "";

  if (team.integration_passed) {
    return { label: "passing", reason: counted, tone: "pass" };
  }
  if (!team.revision) {
    return { label: "nothing submitted", reason: "", tone: "none" };
  }

  const borrowed = team.integration_substituted ?? [];
  if (team.integration_verdict === "AC" && borrowed.length) {
    return {
      label: "not credited",
      reason:
        `suite passes${counted ? ` (${counted})` : ""}, but ` +
        `${parts(borrowed)} ran on reference code`,
      tone: "uncredited",
    };
  }

  const broken = team.integration_failing_parts ?? [];
  return {
    label: "failing",
    reason: broken.length
      ? `${parts(broken)} fails${counted ? ` · ${counted}` : ""}`
      : counted,
    tone: "fail",
  };
}

export const INTEGRATION_TONES: Record<IntegrationTone, string> = {
  pass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  uncredited: "border-amber-200 bg-amber-50 text-amber-800",
  fail: "border-red-200 bg-red-50 text-red-700",
  none: "border-slate-200 bg-slate-50 text-slate-500",
};
