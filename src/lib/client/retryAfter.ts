/** The longest wait worth printing. Past this the number is not something a
 *  person counts down, and a wrong header should not put one on screen. */
const MAX_SECONDS = 300;

/** Say how long to wait when the server said so.
 *
 *  `Retry-After` is used only as a whole number of seconds from 1 to 300.
 *  Absent, a date, or anything else, the message is returned as it was sent.
 *  Otherwise the message keeps its first sentence and the wait replaces the
 *  rest: "Sign-in is busy. Try again in 5 seconds."
 */
export function withRetryAfter(
  message: string,
  retryAfter: string | null | undefined,
): string {
  const value = (retryAfter ?? "").trim();
  if (!/^\d{1,3}$/.test(value)) return message;
  const seconds = Number(value);
  if (seconds < 1 || seconds > MAX_SECONDS) return message;
  const lead = message.split(/(?<=\.)\s+/)[0].replace(/\.$/, "");
  return `${lead}. Try again in ${seconds} second${seconds === 1 ? "" : "s"}.`;
}
