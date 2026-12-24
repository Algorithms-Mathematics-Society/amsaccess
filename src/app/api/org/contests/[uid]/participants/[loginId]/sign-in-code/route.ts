import { NextResponse } from "next/server";
import { callAmsApi, errorMessage } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";

const headers = { "Cache-Control": "no-store" };

/**
 * A one-time sign-in code for staff to read out when the email is not arriving.
 *
 * The answer is as sensitive as a password: never cache it and never log it.
 * 404 means the feature is off, or the API is older than it.
 */
export async function POST(
  _request: Request,
  ctx: { params: Promise<{ uid: string; loginId: string }> },
) {
  const subject = await requireSubject();
  if (!subject)
    return NextResponse.json(
      { error: "Sign in required." },
      { status: 401, headers },
    );

  const { uid, loginId } = await ctx.params;
  const res = await callAmsApi(
    "POST",
    `/contests/${encodeURIComponent(uid)}/participants/${encodeURIComponent(loginId)}/sign-in-code`,
    {},
    subject,
  );
  return NextResponse.json(
    res.ok ? res.data : { error: errorMessage(res.data) },
    { status: res.status, headers },
  );
}
