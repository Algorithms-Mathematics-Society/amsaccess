import { NextRequest, NextResponse } from "next/server";
import { requireSubject } from "@/lib/server/session";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";
import { claimSlot, getParticipantState } from "@/lib/server/interviewStore";

export const dynamic = "force-dynamic";

function limited(retryAfter: number) {
  return NextResponse.json(
    { error: "Too many requests. Try again shortly." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

export async function GET(request: NextRequest) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const rl = await checkRequestRateLimitAsync(request, "privateRead", ["finals-interviews"], subject);
  if (rl.limited) return limited(rl.retryAfter);
  return NextResponse.json(await getParticipantState(subject));
}

export async function POST(request: NextRequest) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const rl = await checkRequestRateLimitAsync(request, "orgWrite", ["finals-interviews"], subject);
  if (rl.limited) return limited(rl.retryAfter);

  const body = (await request.json().catch(() => null)) as { slotId?: unknown } | null;
  if (typeof body?.slotId !== "string") {
    return NextResponse.json({ error: "Invalid slot." }, { status: 400 });
  }
  const result = await claimSlot(subject, body.slotId);
  if (result.ok) return NextResponse.json({ ok: true, slotId: result.slotId });
  if (result.reason === "taken") {
    return NextResponse.json({ error: "That slot was just taken — pick another." }, { status: 409 });
  }
  return NextResponse.json({ error: "Invalid slot." }, { status: 400 });
}
