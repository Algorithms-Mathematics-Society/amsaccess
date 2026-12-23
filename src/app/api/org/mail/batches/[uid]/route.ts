import { NextResponse } from "next/server";
import { callAmsApi, errorMessage, streamedJson } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";
import { proxy } from "../../_proxy";

type Ctx = { params: Promise<{ uid: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const { uid } = await ctx.params;
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  // Every message of the send, so it grows with the roster.
  const res = await callAmsApi("GET", `/mail/batches/${encodeURIComponent(uid)}`, null, subject);
  if (!res.ok) return NextResponse.json({ error: errorMessage(res.data) }, { status: res.status });
  return streamedJson(res.data);
}

/** `?action=retry-failed` */
export async function POST(request: Request, ctx: Ctx) {
  const { uid } = await ctx.params;
  const action = new URL(request.url).searchParams.get("action");
  if (action !== "retry-failed") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  return proxy("POST", `/mail/batches/${encodeURIComponent(uid)}/retry-failed`, {});
}
