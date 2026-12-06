import { NextRequest, NextResponse } from "next/server";
import { callAmsApi, errorMessage } from "@/lib/server/amsApi";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";
import { finalistCookieOptions, mintFinalistValue, FINALIST_COOKIE } from "@/lib/server/finalsSession";

type LoginOut = {
  user?: { uid?: string; display_name?: string; username?: string };
};

/** Sign a finalist in with the credential from their contest slip. */
export async function POST(request: NextRequest) {
  const rl = await checkRequestRateLimitAsync(request, "auth", ["finals-login"]);
  if (rl.limited) {
    return NextResponse.json(
      { error: "Too many attempts. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }

  const body = (await request.json().catch(() => null)) as
    | { login_id?: unknown; password?: unknown }
    | null;
  const loginId = typeof body?.login_id === "string" ? body.login_id.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!loginId || !password) {
    return NextResponse.json(
      { error: "Enter the login id and password from your contest slip." },
      { status: 400 },
    );
  }

  // The participant login is the only thing that can verify this credential,
  // and it is reached with the internal secret rather than a subject: the
  // caller has not proved an identity yet, which is the point of the call.
  const res = await callAmsApi<LoginOut>(
    "POST",
    "/participant/login",
    { login_id: loginId, password },
    null,
  );
  if (!res.ok) {
    const status = res.status === 401 ? 401 : res.status;
    return NextResponse.json(
      { error: res.status === 401 ? "That login id and password did not match." : errorMessage(res.data) },
      { status },
    );
  }

  const user = res.data.user;
  if (!user?.uid || !user.username) {
    return NextResponse.json({ error: "Could not sign you in." }, { status: 502 });
  }

  const out = NextResponse.json({
    ok: true,
    display_name: user.display_name ?? "",
  });
  out.cookies.set(
    FINALIST_COOKIE,
    mintFinalistValue({
      uid: user.uid,
      loginId: user.username,
      displayName: user.display_name ?? "",
    }),
    finalistCookieOptions(),
  );
  return out;
}
