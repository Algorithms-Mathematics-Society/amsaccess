import { NextResponse } from "next/server";
import { photoFromAmsApi } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";

/** "entry", "exit", or a frame's position in the strip. */
function isFrame(kind: string): boolean {
  return kind === "entry" || kind === "exit" || /^\d{1,4}$/.test(kind);
}

/** One photograph of a sitting. */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ uid: string; sessionUid: string; kind: string }> },
) {
  const subject = await requireSubject();
  if (!subject)
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { uid, sessionUid, kind } = await ctx.params;
  if (!isFrame(kind))
    return NextResponse.json({ error: "Unknown photo." }, { status: 404 });

  return photoFromAmsApi(
    `/contests/${encodeURIComponent(uid)}/invigilation` +
      `/sessions/${encodeURIComponent(sessionUid)}/photo/${encodeURIComponent(kind)}`,
    subject,
    { missing: "No photo for this session.", failed: "Cannot load photo." },
  );
}
