import { NextResponse } from "next/server";
import { photoFromAmsApi } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";

/** The frame captured when a flag was raised. Older flags carry none, and the
 *  list already says so with has_image. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ uid: string; flagUid: string }> },
) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { uid, flagUid } = await params;
  return photoFromAmsApi(
    `/students/${encodeURIComponent(uid)}/invigilation/flag/${encodeURIComponent(flagUid)}`,
    subject,
    { missing: "No image for this flag.", failed: "Cannot load image." },
  );
}
