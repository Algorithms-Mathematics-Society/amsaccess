import { NextRequest, NextResponse } from "next/server";
import { callAmsApi } from "@/lib/server/amsApi";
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
    // Anyone can reach this form and it prints what it is sent, so the words
    // are chosen here. An upstream body can be a gateway's HTML, a validation
    // trace or the name of a missing setting, none of it for a finalist.
    // 422 is the API refusing the shape of the id: still not a match.
    if (res.status === 401 || res.status === 422) {
      return NextResponse.json(
        { error: "That login id and password did not match." },
        { status: 401 },
      );
    }
    if (res.status === 429 || res.status === 503) {
      return NextResponse.json(
        { error: "Sign-in is busy. Wait a few seconds and try again." },
        {
          status: res.status,
          headers: res.retryAfter ? { "Retry-After": res.retryAfter } : undefined,
        },
      );
    }
    return NextResponse.json(
      { error: "Could not sign you in. Try again shortly." },
      { status: 502 },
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
