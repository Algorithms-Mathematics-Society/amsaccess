import { NextResponse } from "next/server";
import { binaryFromAmsApi } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";

/** One statement image of a version, for the staff preview. */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ uid: string; versionUid: string; sha256: string }> },
) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { uid, versionUid, sha256 } = await ctx.params;
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  return binaryFromAmsApi(
    `/problems/${encodeURIComponent(uid)}/versions/${encodeURIComponent(versionUid)}/assets/${encodeURIComponent(sha256)}`,
    subject,
  );
}
