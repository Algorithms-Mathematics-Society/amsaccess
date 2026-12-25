import { createHmac, timingSafeEqual } from "crypto";

/**
 * The cookie value of a console that has one shared login: the finals desk
 * and the AMS admin.
 *
 * The purpose is part of what is signed, so a value counts for one console
 * only. src/middleware.ts checks the admin one by itself, because it cannot
 * use Node's crypto.
 */
export type ConsolePurpose = "finals-desk" | "ams-admin";

export function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

const sign = (purpose: ConsolePurpose, payload: string, secret: string) =>
  createHmac("sha256", secret)
    .update(`${purpose}.v1.${payload}`)
    .digest("base64url");

/** `<base64url payload>.<signature>` */
export function mintConsoleToken(
  purpose: ConsolePurpose,
  { user, secret }: { user: string; secret: string },
  ttlMs: number,
): string {
  const payload = Buffer.from(
    JSON.stringify({ user, exp: Date.now() + ttlMs }),
  ).toString("base64url");
  return `${payload}.${sign(purpose, payload, secret)}`;
}

export function isConsoleToken(
  purpose: ConsolePurpose,
  token: string,
  { user, secret }: { user: string; secret: string },
): boolean {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  if (!safeEqual(signature, sign(purpose, payload, secret))) return false;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { user?: unknown; exp?: unknown };
    return (
      parsed.user === user &&
      typeof parsed.exp === "number" &&
      parsed.exp > Date.now()
    );
  } catch {
    return false;
  }
}
