import { NextRequest, NextResponse } from "next/server";
import { readJsonObject } from "@/lib/server/body";
import { isFinalsDeskAuthenticated } from "@/lib/server/finalsDesk";
import { callPasses, deskUnauthorized, deskUnconfigured } from "@/lib/server/finalsDeskApi";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!(await isFinalsDeskAuthenticated())) return deskUnauthorized();
  // Deliberately not rate limited: a queue of forty people at the door is a
  // burst of scans from one device, and a 429 here means a human stops working.
  const body = await readJsonObject(request);
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!code) return NextResponse.json({ error: "No code read." }, { status: 422 });

  const result = await callPasses("POST", "/scan", { code });
  if (!result) return deskUnconfigured();
  return NextResponse.json(result.data, { status: result.status });
}
