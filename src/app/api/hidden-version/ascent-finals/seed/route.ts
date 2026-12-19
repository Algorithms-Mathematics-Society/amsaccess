import { NextResponse } from "next/server";
import { isFinalsDeskAuthenticated } from "@/lib/server/finalsDesk";
import { callPasses, deskUnauthorized, deskUnconfigured } from "@/lib/server/finalsDeskApi";

export const dynamic = "force-dynamic";

export async function POST() {
  if (!(await isFinalsDeskAuthenticated())) return deskUnauthorized();
  const result = await callPasses("POST", "/seed", {});
  if (!result) return deskUnconfigured();
  return NextResponse.json(result.data, { status: result.status });
}
