import { cookies } from "next/headers";
import { readOwnCookie } from "@/lib/server/ownCookie";
import { isConsoleToken, mintConsoleToken, safeEqual } from "@/lib/server/consoleToken";
import { firstSetting } from "@/lib/server/env";

const COOKIE_NAME = "ams_admin_session";
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

type AdminConfig = {
  user: string;
  pass: string;
  secret: string;
};

function adminConfig(): AdminConfig | null {
  const user = process.env.AMSADMIN_USER ?? "";
  const pass = process.env.AMSADMIN_PASSWORD ?? "";
  if (!user.trim() || !pass.trim()) return null;

  return {
    user,
    pass,
    // Mirrored in src/middleware.ts.
    secret: firstSetting(
      process.env.AMSADMIN_SESSION_SECRET,
      process.env.AUTH_SECRET,
      process.env.NEXTAUTH_SECRET,
      pass,
    ),
  };
}

export async function isAmsAdminAuthenticated() {
  const config = adminConfig();
  if (!config) return false;

  const token = (await readOwnCookie(COOKIE_NAME)) ?? "";
  return token !== "" && isConsoleToken("ams-admin", token, config);
}

export async function setAmsAdminSession() {
  const config = adminConfig();
  if (!config) throw new Error("AMS admin credentials are not configured.");

  const store = await cookies();
  store.set(COOKIE_NAME, mintConsoleToken("ams-admin", config, SESSION_TTL_MS), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: SESSION_TTL_MS / 1000,
    path: "/",
  });
}

export async function clearAmsAdminSession() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export function isValidAmsAdminCredential(user: string, pass: string) {
  const config = adminConfig();
  if (!config) return false;
  return safeEqual(user, config.user) && safeEqual(pass, config.pass);
}
