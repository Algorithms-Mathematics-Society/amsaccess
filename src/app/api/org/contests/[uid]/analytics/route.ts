import { NextResponse } from "next/server";
import { callAmsApi, errorMessage } from "@/lib/server/amsApi";
import { staffRefusal } from "@/lib/server/contestAccess";
import { requireSubject } from "@/lib/server/session";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ uid: string }> },
) {
  const subject = await requireSubject();
  if (!subject)
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const refusal = await staffRefusal(subject);
  if (refusal) {
    return NextResponse.json({ error: errorMessage(refusal.data) }, { status: refusal.status });
  }

  const { uid } = await ctx.params;
  const res = await callAmsApi(
    "GET",
    `/contests/${encodeURIComponent(uid)}/analytics`,
    null,
    subject,
  );
  if (!res.ok)
    return NextResponse.json(
      { error: errorMessage(res.data) },
      { status: res.status },
    );
  return NextResponse.json(res.data);
}
