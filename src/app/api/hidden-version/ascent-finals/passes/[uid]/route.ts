import { NextRequest, NextResponse } from "next/server";
import { readJsonObject } from "@/lib/server/body";
import { isFinalsDeskAuthenticated } from "@/lib/server/finalsDesk";
import { callPasses, deskUnauthorized, deskUnconfigured } from "@/lib/server/finalsDeskApi";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ uid: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  if (!(await isFinalsDeskAuthenticated())) return deskUnauthorized();
  const rl = await checkRequestRateLimitAsync(request, "adminWrite", ["finals-pass-edit"]);
  if (rl.limited) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }
  const { uid } = await params;
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Unreadable request." }, { status: 422 });

  // Forward only what the desk is allowed to change, so a stray field in the
  // browser cannot reach the API as something it will try to interpret.
  const payload: Record<string, unknown> = {};
  if (typeof body.display_name === "string" && body.display_name.trim()) {
    payload.display_name = body.display_name.trim();
  }
  if (typeof body.email === "string" && body.email.trim()) payload.email = body.email.trim();
  if (body.role === "finalist" || body.role === "attendee") payload.role = body.role;
  if (body.clear_marks === true) payload.clear_marks = true;
  if (body.mark_ticket_sent === true) payload.mark_ticket_sent = true;
  if (Object.keys(payload).length === 0) {
    return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  }

  const result = await callPasses("PATCH", `/${encodeURIComponent(uid)}`, payload);
  if (!result) return deskUnconfigured();
  return NextResponse.json(result.data, { status: result.status });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  if (!(await isFinalsDeskAuthenticated())) return deskUnauthorized();
  const rl = await checkRequestRateLimitAsync(request, "adminWrite", ["finals-pass-delete"]);
  if (rl.limited) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }
  const { uid } = await params;
  const result = await callPasses("DELETE", `/${encodeURIComponent(uid)}`);
  if (!result) return deskUnconfigured();
  if (result.status === 204) return new NextResponse(null, { status: 204 });
  return NextResponse.json(result.data, { status: result.status });
}
