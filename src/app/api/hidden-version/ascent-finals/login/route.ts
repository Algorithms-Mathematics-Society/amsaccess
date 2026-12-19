import { NextRequest, NextResponse } from "next/server";
import {
  isFinalsDeskConfigured,
  isValidFinalsDeskCredential,
  setFinalsDeskSession,
} from "@/lib/server/finalsDesk";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  // The desk password is short and gets read aloud. Rate limiting is doing
  // more of the work here than the password is, so it comes first.
  const rl = await checkRequestRateLimitAsync(request, "auth", ["finals-desk"]);
  if (rl.limited) {
    return NextResponse.json(
      { error: "Too many attempts. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }
  if (!isFinalsDeskConfigured()) {
    return NextResponse.json({ error: "The finals desk is not configured." }, { status: 503 });
  }
  const body = (await request.json().catch(() => null)) as {
    user?: unknown;
    password?: unknown;
  } | null;
  if (
    typeof body?.user !== "string" ||
    typeof body.password !== "string" ||
    !isValidFinalsDeskCredential(body.user, body.password)
  ) {
    return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
  }
  await setFinalsDeskSession();
  return NextResponse.json({ ok: true });
}
