import { NextResponse } from "next/server";
import { callAmsApi } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";

/** Whether staff can create sign-in codes. An API that is older than them
 *  leaves the field out, and one that has them switched off says false. */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  const subject = await requireSubject();
  if (!subject)
    return NextResponse.json({ error: "Sign in required." }, { status: 401, headers });

  const res = await callAmsApi<{ email_sign_in?: unknown }>(
    "GET",
    "/client/version",
    null,
    subject,
  );
  return NextResponse.json(
    { available: res.ok && res.data?.email_sign_in === true },
    { headers },
  );
}
