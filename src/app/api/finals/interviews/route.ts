import { NextRequest, NextResponse } from "next/server";
import { readJsonObject } from "@/lib/server/body";
import { requireSubject } from "@/lib/server/session";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";
import { getAccess } from "@/lib/server/finalsAccess";
import { getFinalist } from "@/lib/server/finalsSession";
import { claimSlot, getParticipantState } from "@/lib/server/interviewStore";

export const dynamic = "force-dynamic";

function limited(retryAfter: number) {
  return NextResponse.json(
    { error: "Too many requests. Try again shortly." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

const notFinalist = () => NextResponse.json({ error: "You are not on the finalist list." }, { status: 403 });

/** Who is calling, as the slot page sees them.
 *
 *  The page accepts a finalist's slip session as well as a staff one and keys
 *  the booking by `access.key`. These handlers must answer to the same two
 *  identities under the same key, or the page shows slots nobody can book.
 *  The cookies are read first so an anonymous caller is refused, and a
 *  signed-in one rate limited, before the allowlist or the API is consulted.
 */
async function caller() {
  const subject = await requireSubject();
  const finalist = await getFinalist();
  if (!subject && !finalist) return null;
  return {
    limitKey: finalist ? `participant:${finalist.uid}` : `subject:${subject}`,
    access: () => getAccess(subject),
  };
}

export async function GET(request: NextRequest) {
  const who = await caller();
  if (!who) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const rl = await checkRequestRateLimitAsync(request, "privateRead", ["finals-interviews"], who.limitKey);
  if (rl.limited) return limited(rl.retryAfter);
  const access = await who.access();
  if (!access?.eligible) return notFinalist();
  return NextResponse.json(await getParticipantState(access.key));
}

export async function POST(request: NextRequest) {
  const who = await caller();
  if (!who) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const rl = await checkRequestRateLimitAsync(request, "orgWrite", ["finals-interviews"], who.limitKey);
  if (rl.limited) return limited(rl.retryAfter);

  const access = await who.access();
  if (!access?.eligible) return notFinalist();

  const body = await readJsonObject(request);
  if (typeof body?.slotId !== "string") {
    return NextResponse.json({ error: "Invalid slot." }, { status: 400 });
  }
  const result = await claimSlot(access.key, body.slotId);
  if (result.ok) return NextResponse.json({ ok: true, slotId: result.slotId });
  if (result.reason === "taken") {
    return NextResponse.json({ error: "That slot was just taken — pick another." }, { status: 409 });
  }
  return NextResponse.json({ error: "Invalid slot." }, { status: 400 });
}
