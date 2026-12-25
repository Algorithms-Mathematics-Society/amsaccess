import { NextResponse } from "next/server";
import { photoFromAmsApi } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";

/** A student's face: the entry photo of their last sitting. */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ uid: string }> },
) {
  const subject = await requireSubject();
  if (!subject)
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { uid } = await ctx.params;
  return photoFromAmsApi(`/students/${encodeURIComponent(uid)}/photo`, subject, {
    missing: "No photo.",
    failed: "Cannot load photo.",
  });
}
