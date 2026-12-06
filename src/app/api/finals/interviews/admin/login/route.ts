import { NextRequest, NextResponse } from "next/server";
import { isValidAmsAdminCredential, setAmsAdminSession } from "@/lib/server/amsAdmin";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";

export async function POST(request: NextRequest) {
  const rl = await checkRequestRateLimitAsync(request, "auth", ["finals-admin"]);
  if (rl.limited) {
    return NextResponse.json(
      { error: "Too many attempts. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }
  const body = (await request.json().catch(() => null)) as { user?: unknown; password?: unknown } | null;
  if (
    typeof body?.user !== "string" ||
    typeof body.password !== "string" ||
    !isValidAmsAdminCredential(body.user, body.password)
  ) {
    return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
  }
  await setAmsAdminSession();
  return NextResponse.json({ ok: true });
}
