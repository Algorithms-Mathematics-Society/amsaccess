import { NextRequest, NextResponse } from "next/server";
import { isAmsAdminAuthenticated } from "@/lib/server/amsAdmin";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";
import { getMeetLinks, isHttpUrl, setMeetLink } from "@/lib/server/interviewStore";

export const dynamic = "force-dynamic";

const unauthorized = () => NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });

export async function GET() {
  if (!(await isAmsAdminAuthenticated())) return unauthorized();
  return NextResponse.json(await getMeetLinks());
}

export async function POST(request: NextRequest) {
  if (!(await isAmsAdminAuthenticated())) return unauthorized();
  const rl = await checkRequestRateLimitAsync(request, "adminWrite", ["finals-links"]);
  if (rl.limited) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }
  const body = (await request.json().catch(() => null)) as { lane?: unknown; url?: unknown } | null;
  if ((body?.lane !== "A" && body?.lane !== "B") || !isHttpUrl(body.url)) {
    return NextResponse.json({ error: "Lane must be A or B and the link an http(s) URL." }, { status: 400 });
  }
  await setMeetLink(body.lane, body.url);
  return NextResponse.json({ ok: true });
}
