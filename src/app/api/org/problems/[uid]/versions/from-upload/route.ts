import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/server/body";
import { callAmsApi, errorMessage } from "@/lib/server/amsApi";
import { requireSubject } from "@/lib/server/session";

// The API pulls the zip back out of storage and reads every test before it
// answers, which for a large package is well past the default timeout.
export const maxDuration = 120;

/** Turn a package the browser already put in storage into a new version. */
export async function POST(request: Request, ctx: { params: Promise<{ uid: string }> }) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { uid } = await ctx.params;
  const body = await readJsonObject(request);
  if (!body || typeof body.key !== "string") {
    return NextResponse.json({ error: "Missing upload key." }, { status: 400 });
  }
  const res = await callAmsApi(
    "POST",
    `/problems/${encodeURIComponent(uid)}/versions/from-upload`,
    { key: body.key },
    subject,
    115_000,
  );
  if (!res.ok) return NextResponse.json({ error: errorMessage(res.data) }, { status: res.status });
  return NextResponse.json(res.data, { status: 201 });
}
