/** Checks shared by the create form and the settings on a contest. Each returns
 *  what is wrong, in words, or "" when the value can be sent. */

export function penaltyProblem(minutes: number): string {
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= 240
    ? ""
    : "The penalty must be a whole number of minutes from 0 to 240.";
}

export function freezeProblem(minutes: number): string {
  return Number.isInteger(minutes) && minutes >= 0
    ? ""
    : "The freeze must be a whole number of minutes, 0 or more.";
}

/** The API builds a contest's short name from these characters only. */
export const TITLE_NEEDS_LATIN =
  "Add at least one Latin letter or digit to the title. The contest's short name is made from them.";

export function titleProblem(title: string): string {
  return !title.trim() || /[a-z0-9]/i.test(title) ? "" : TITLE_NEEDS_LATIN;
}

export function freezeLabel(minutes: number | undefined): string {
  if (minutes === undefined) return "Scoreboard freeze";
  return minutes === 0 ? "No freeze" : `Freezes ${minutes} min before the end`;
}
