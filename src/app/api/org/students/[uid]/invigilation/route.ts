import { NextResponse } from "next/server";
import { callAmsApi, errorMessage, streamedJson } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";

/** Every contest this student sat, with the frames taken while they sat it. */
export async function GET(_r: Request, ctx: { params: Promise<{ uid: string }> }) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { uid } = await ctx.params;
  const res = await callAmsApi("GET", `/students/${encodeURIComponent(uid)}/invigilation`, null, subject);
  if (!res.ok) return NextResponse.json({ error: errorMessage(res.data) }, { status: res.status });
  return streamedJson(res.data);
}
