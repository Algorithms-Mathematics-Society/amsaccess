import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PRIVATE_CACHE_CONTROL = "no-store, no-cache, must-revalidate, proxy-revalidate";

/** The one path allowed a camera. Mirrored in next.config.mjs. */
const DESK_PATH = "/hidden-version/ascent-finals";

const LOCKED_DOWN_PERMISSIONS = "camera=(), microphone=(), geolocation=(), payment=()";
const DESK_PERMISSIONS = "camera=(self), microphone=(), geolocation=(), payment=()";

export function permissionsPolicyFor(pathname: string) {
  // An empty camera allowlist disables the lens outright rather than
  // prompting, so the desk has to be named explicitly or its scanner is dead
  // with no error the browser will show anyone.
  return pathname === DESK_PATH || pathname.startsWith(`${DESK_PATH}/`)
    ? DESK_PERMISSIONS
    : LOCKED_DOWN_PERMISSIONS;
}

function setSecurityHeaders(response: NextResponse, pathname = "") {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", permissionsPolicyFor(pathname));
  return response;
}

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", PRIVATE_CACHE_CONTROL);
  return setSecurityHeaders(response);
}

// Verifies the HMAC-SHA256 signed ams_admin_session cookie using Web Crypto
// (the only crypto API available in the Edge runtime). Replicates the signing
// logic from src/lib/server/consoleToken.ts, which uses Node.js crypto and cannot
// run in middleware. crypto.subtle.verify is constant-time by spec.
async function verifyAmsAdminToken(token: string): Promise<boolean> {
  const user = process.env.AMSADMIN_USER ?? "";
  const pass = process.env.AMSADMIN_PASSWORD ?? "";
  if (!user.trim() || !pass.trim() || !token) return false;
  // Mirror the secret resolution order in amsAdmin.ts: a blank one is unset.
  const secret =
    [process.env.AMSADMIN_SESSION_SECRET, process.env.AUTH_SECRET, process.env.NEXTAUTH_SECRET].find((value) =>
      value?.trim(),
    ) ?? pass;

  // Token format: base64url(payload_json).base64url(hmac_sha256)
  const dot = token.indexOf(".");
  if (dot === -1) return false;
  const payload = token.slice(0, dot);
  const sigB64url = token.slice(dot + 1);

  // Decode the base64url signature to an ArrayBuffer
  let sigBuffer: ArrayBuffer;
  try {
    const base64 = sigB64url.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64);
    sigBuffer = new ArrayBuffer(binary.length);
    const view = new Uint8Array(sigBuffer);
    for (let i = 0; i < binary.length; i++) view[i] = binary.charCodeAt(i);
  } catch {
    return false;
  }

  // Import secret and verify signature — crypto.subtle.verify is constant-time by spec
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify("HMAC", key, sigBuffer, new TextEncoder().encode(`ams-admin.v1.${payload}`));
    if (!valid) return false;
  } catch {
    return false;
  }

  // Decode payload and check user identity and expiry
  try {
    const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
    const json = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    const parsed = JSON.parse(json) as { user?: unknown; exp?: unknown };
    return parsed.user === user && typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

// Read the expiry out of an `ams_session` cookie: `<subject>.<exp>.<sig>`,
// where exp is epoch seconds. See mintSessionValue in lib/server/session.ts,
// which is the canonical implementation — this is a second, deliberately
// minimal parser because middleware runs on the edge runtime and cannot
// import the `next/headers` code path.
//
// Intentionally a UX check only, not a security one: the signature is
// verified in readSessionValue on every API call. This exists so an expired
// session redirects at the page level instead of showing a blank dashboard
// waiting for 401s.
//
// The Cognito-backed cookie is a compact signed value, not a JWT. Treating it
// as base64 JSON would make every session look expired and cause a login loop.
function isSessionCookieExpired(cookie: string): boolean {
  const parts = cookie.split(".");
  if (parts.length !== 3) return true;

  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt)) return true;

  return expiresAt * 1000 < Date.now();
}

/** The sign-in page, with the page to come back to. It opens the dashboard by
 *  itself, and the sign-in page checks the address again (see returnPath). */
function orgLoginUrl(request: NextRequest): URL {
  const login = new URL("/org/login", request.url);
  const { pathname } = request.nextUrl;
  if (pathname === "/org" || pathname === "/org/dashboard") return login;
  const search = new URLSearchParams(request.nextUrl.search);
  // Added by the router when it fetches a page instead of opening it.
  search.delete("_rsc");
  login.searchParams.set("next", `${pathname}${search.size ? `?${search}` : ""}`);
  return login;
}

// A route parameter is one name. One that decodes to a separator, a query, a
// fragment, a control character or a dot segment is not, and no real caller
// sends it: uids, login ids, handles, template names and asset hashes hold
// none of these. `(?:25)*` covers a value that was encoded more than once.
const NOT_ONE_NAME =
  /%(?:25)*(?:2f|5c|3f|23|[01][0-9a-f]|7f)|(?:^|\/)(?:\.|%(?:25)*2e){1,2}(?=\/|$)/i;

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // First, so an API path is never given the page headers or the org host's
  // rewrite below. The guard in lib/server/amsApi.ts is the one that must
  // hold; this stops the same request before any handler sees it.
  if (pathname.startsWith("/api/")) {
    return NOT_ONE_NAME.test(pathname)
      ? noStore(NextResponse.json({ error: "That address is not valid." }, { status: 400 }))
      : NextResponse.next();
  }

  const hostname = request.headers.get("host") ?? "";

  // Keep the public website at the apex/www hosts. The app host opens the
  // download page without changing its public root URL or query parameters.
  if (pathname === "/") {
    if (/^app\.amsaccess\.com(?::[0-9]+)?$/i.test(hostname)) {
      const url = request.nextUrl.clone();
      url.pathname = "/download";
      return noStore(NextResponse.rewrite(url));
    }
    return NextResponse.next();
  }

  // Subdomain routing: org.amsaccess.com → /org/*
  if (hostname.startsWith("org.") && !pathname.startsWith("/org")) {
    const url = request.nextUrl.clone();
    url.pathname = `/org${pathname === "/" ? "/login" : pathname}`;
    return noStore(NextResponse.rewrite(url));
  }

  const response = noStore(NextResponse.next());

  // The Firms portal uses the same signed Cognito session as the AWS-backed
  // organization console. API routes enforce firm roles; middleware ensures
  // authenticated documents are never cached by a browser or CDN.
  if (pathname.startsWith("/firms")) {
    return response;
  }

  if (pathname.startsWith("/amsadmin")) {
    if (pathname === "/amsadmin/login") return response;
    const adminCookie = request.cookies.get("ams_admin_session")?.value ?? "";
    if (!adminCookie || !(await verifyAmsAdminToken(adminCookie))) {
      return noStore(NextResponse.redirect(new URL("/amsadmin/login", request.url)));
    }
    return response;
  }

  if (
    pathname === "/access-admin-only" ||
    pathname === "/org/login" ||
    pathname === "/org/signup"
  ) {
    return response;
  }

  const sessionCookie = request.cookies.get("ams_session")?.value;

  if (pathname.startsWith("/admin")) {
    if (!sessionCookie || isSessionCookieExpired(sessionCookie)) {
      return noStore(NextResponse.redirect(new URL("/access-admin-only", request.url)));
    }
    return response;
  }

  if (pathname.startsWith("/org")) {
    if (!sessionCookie || isSessionCookieExpired(sessionCookie)) {
      return noStore(NextResponse.redirect(orgLoginUrl(request)));
    }
    return response;
  }

  return response;
}

export const config = {
  matcher: [
    {
      source: "/",
      has: [{ type: "host", value: "app\\.amsaccess\\.com" }],
    },
    "/access-admin-only",
    "/admin/:path*",
    "/org/:path*",
    "/amsadmin/:path*",
    "/firms/:path*",
    // Only API paths holding an encoded character. Matching all of /api would
    // put a request body limit in front of the package uploads.
    "/api/:path(.*%.*)",
  ],
};
