import { NextRequest, NextResponse } from "next/server";
import { isFinalsDeskAuthenticated } from "@/lib/server/finalsDesk";
import { callPasses, deskUnauthorized, deskUnconfigured } from "@/lib/server/finalsDeskApi";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isFinalsDeskAuthenticated())) return deskUnauthorized();
  const result = await callPasses("GET", "");
  if (!result) return deskUnconfigured();
  return NextResponse.json(result.data, { status: result.status });
}

export async function POST(request: NextRequest) {
  if (!(await isFinalsDeskAuthenticated())) return deskUnauthorized();
  const rl = await checkRequestRateLimitAsync(request, "adminWrite", ["finals-pass-create"]);
  if (rl.limited) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }
  const body = (await request.json().catch(() => null)) as {
    display_name?: unknown;
    email?: unknown;
    role?: unknown;
  } | null;
  const name = typeof body?.display_name === "string" ? body.display_name.trim() : "";
  if (!name) return NextResponse.json({ error: "A name is required." }, { status: 400 });
  const role = body?.role === "finalist" ? "finalist" : "attendee";
  const email = typeof body?.email === "string" && body.email.trim() ? body.email.trim() : null;

  const payload: Record<string, unknown> = { display_name: name, role };
  if (email) payload.email = email;
  const result = await callPasses("POST", "", payload);
  if (!result) return deskUnconfigured();
  return NextResponse.json(result.data, { status: result.status });
}
