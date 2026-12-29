import { createHmac, timingSafeEqual } from "crypto";
import { readOwnCookie } from "@/lib/server/ownCookie";

/** A finalist's own session, separate from the staff one.
 *
 *  Staff sign in through Cognito; finalists have no Cognito account at all,
 *  only the printed credential from their slip. Pointing them at the staff
 *  login could never have worked. This is the second identity the finals
 *  pages accept, kept in its own cookie so that neither login can be
 *  mistaken for the other, and so a finalist never holds a staff subject.
 */
export const FINALIST_COOKIE = "ams_finalist";

const MAX_AGE_SECONDS = 12 * 60 * 60;

export type Finalist = { uid: string; loginId: string; displayName: string };

function signingKey(): string {
  // `||`, not `??`: a secret set to the empty string is no secret.
  return (
    process.env.AMS_SESSION_SECRET || process.env.AMS_INTERNAL_API_SECRET || ""
  );
}

/** Null when there is no key: an HMAC under the empty string is one anybody
 *  can compute, so without a key nothing is minted and nothing verifies.
 *
 *  The staff cookie is `<subject>.<expiry>.<signature>` under this same key,
 *  the same shape as this one. Signed bare, a finalist's value pasted into
 *  the staff cookie verified there as a session whose subject was the
 *  payload. The prefix carries dots, which a staff subject cannot, so no
 *  value the staff parser accepts can be signed over these bytes.
 */
function sign(value: string): string | null {
  const key = signingKey();
  if (!key) return null;
  return createHmac("sha256", key)
    .update(`finalist.v1.${value}`)
    .digest("base64url");
}

/** `<base64url payload>.<expiry>.<signature>` */
export function mintFinalistValue(finalist: Finalist): string {
  const expiresAt = Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS;
  const body = Buffer.from(JSON.stringify(finalist)).toString("base64url");
  const payload = `${body}.${expiresAt}`;
  const signature = sign(payload);
  if (!signature) throw new Error("Finalist sessions need a signing key.");
  return `${payload}.${signature}`;
}

export function readFinalistValue(raw: string): Finalist | null {
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [body, expiry, signature] = parts;

  const expected = sign(`${body}.${expiry}`);
  if (!expected) return null;
  // Constant-time: a timing oracle on the signature is the whole attack.
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  // The expiry is inside the signed payload, so editing the cookie cannot
  // extend it, unlike the browser-owned Max-Age.
  const expiresAt = Number(expiry);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now() / 1000) return null;

  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") return null;
    const f = parsed as Partial<Finalist>;
    if (typeof f.uid !== "string" || typeof f.loginId !== "string") return null;
    return {
      uid: f.uid,
      loginId: f.loginId,
      displayName: typeof f.displayName === "string" ? f.displayName : "",
    };
  } catch {
    return null;
  }
}

export function finalistCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  };
}

export async function getFinalist(): Promise<Finalist | null> {
  const raw = await readOwnCookie(FINALIST_COOKIE);
  return raw ? readFinalistValue(raw) : null;
}
