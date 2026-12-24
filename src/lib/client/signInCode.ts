/** A staff sign-in code: reading the answer, and saying why there is none. */

export const SIGN_IN_CODE_MINUTES = 15;

export type SignInCode = {
  code: string;
  /** When it stops working, on this computer's clock (epoch milliseconds). */
  deadline: number;
};

/**
 * The lifetime is measured against the server's `Date` header, because a
 * laptop whose clock is wrong would otherwise hide a good code or keep
 * showing a dead one.
 */
export function parseSignInCode(
  data: unknown,
  serverDate: string | null,
  now: number,
): SignInCode | null {
  if (!data || typeof data !== "object") return null;
  const { code, expires_at } = data as { code?: unknown; expires_at?: unknown };
  if (typeof code !== "string" || !/^\d+$/.test(code)) return null;
  const expires = typeof expires_at === "string" ? Date.parse(expires_at) : NaN;
  if (Number.isNaN(expires)) return null;
  const server = Date.parse(serverDate ?? "");
  const lifetime = expires - (Number.isNaN(server) ? now : server);
  return {
    code,
    deadline: now + Math.min(lifetime, SIGN_IN_CODE_MINUTES * 60_000),
  };
}

/** Two halves, easier to read out: "12345 67890". The API decides the length. */
export function codeGroups(code: string): [string, string] {
  const half = Math.ceil(code.length / 2);
  return [code.slice(0, half), code.slice(half)];
}

/** `status` is 0 when no answer arrived at all. */
export function signInCodeProblem(status: number, reason: string): string {
  if (status === 401)
    return "You have been signed out. Sign in again, then create a code.";
  if (status === 404)
    return /^(participant|contest|organization) not found$/i.test(reason.trim())
      ? "The server could not find this login on this contest. Refresh the roster and try again."
      : "Sign-in codes are not switched on yet. Close this and use Show Credentials to give them their login ID and password instead.";
  if (status === 0 || status >= 500)
    return "No code came back from the server. Try again: a new code replaces any earlier one.";
  return reason || "The code could not be created. Try again.";
}

export function timeLeft(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
