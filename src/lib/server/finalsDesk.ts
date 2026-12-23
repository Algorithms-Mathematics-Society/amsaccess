import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { firstSetting } from "@/lib/server/env";

/**
 * The gate on the finals desk page.
 *
 * Its own cookie and its own credentials, not the org console's. The people
 * who work the door on the day are not the people who administer AMS, and the
 * desk login gets read aloud, typed on a borrowed phone, and left signed in on
 * a tablet by the goodie bags. That is a different blast radius, so it gets a
 * different key and a different cookie.
 *
 * FINALS_DESK_USER / FINALS_DESK_PASSWORD are the real ones. With those unset
 * it falls back to the org admin pair, so the page is reachable the moment it
 * deploys rather than bricked until someone adds an env var.
 */

const COOKIE_NAME = "ams_finals_desk";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // One event day, not one working day.

type DeskConfig = { user: string; pass: string; secret: string };

function deskConfig(): DeskConfig | null {
  const user = process.env.FINALS_DESK_USER ?? process.env.AMSADMIN_USER ?? "";
  const pass = process.env.FINALS_DESK_PASSWORD ?? process.env.AMSADMIN_PASSWORD ?? "";
  if (!user.trim() || !pass.trim()) return null;
  return {
    user,
    pass,
    secret: firstSetting(
      process.env.FINALS_DESK_SESSION_SECRET,
      process.env.AMSADMIN_SESSION_SECRET,
      process.env.AMS_SESSION_SECRET,
      pass,
    ),
  };
}

export function isFinalsDeskConfigured() {
  return deskConfig() !== null;
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function sign(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function createToken(config: DeskConfig) {
  const payload = Buffer.from(
    JSON.stringify({ user: config.user, exp: Date.now() + SESSION_TTL_MS }),
  ).toString("base64url");
  return `${payload}.${sign(payload, config.secret)}`;
}

function verifyToken(token: string, config: DeskConfig) {
  const [payload, signature] = token.split(".");
  if (!payload || !signature || !safeEqual(signature, sign(payload, config.secret))) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      user?: unknown;
      exp?: unknown;
    };
    return parsed.user === config.user && typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export async function isFinalsDeskAuthenticated() {
  const config = deskConfig();
  if (!config) return false;
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value ?? "";
  return token !== "" && verifyToken(token, config);
}

export async function setFinalsDeskSession() {
  const config = deskConfig();
  if (!config) throw new Error("Finals desk credentials are not configured.");
  const store = await cookies();
  store.set(COOKIE_NAME, createToken(config), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: SESSION_TTL_MS / 1000,
    path: "/",
  });
}

export async function clearFinalsDeskSession() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export function isValidFinalsDeskCredential(user: string, pass: string) {
  const config = deskConfig();
  if (!config) return false;
  return safeEqual(user, config.user) && safeEqual(pass, config.pass);
}

/** The contest whose passes this desk manages. */
export function finalsContestUid() {
  // Not a secret, and not worth a deploy to change: the finale's uid, with an
  // env override so the same page serves next year's without a code change.
  // Trimmed because it goes into a path, where amsApi.ts refuses blanks.
  return process.env.FINALS_CONTEST_UID?.trim() || "881b26c9-370d-4ddd-b0d0-e9441c5c9dee";
}

/**
 * The staff identity the desk acts as when it calls ams-api.
 *
 * The desk has its own login, so there is no Cognito session to vouch for, and
 * ams-api's staff routes authorise a *user*, not an app. So one staff subject
 * is configured and the desk acts as them: every pass created or scanned is
 * attributed to that account, which is what the audit trail should say anyway
 * -- the organisation did this, at the door, not any one volunteer.
 */
export function finalsDeskSubject() {
  return process.env.FINALS_DESK_SUBJECT ?? process.env.AMS_STAFF_SUBJECT ?? "";
}

export function isFinalsDeskReady() {
  return isFinalsDeskConfigured() && finalsDeskSubject() !== "";
}
