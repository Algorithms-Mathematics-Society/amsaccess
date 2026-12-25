import { NextResponse } from "next/server";
import { callAmsApi, errorMessage } from "@/lib/server/amsApi";
import { readJsonObject, text } from "@/lib/server/body";
import { contestRefusal } from "@/lib/server/contestAccess";
import { requireSubject } from "@/lib/server/session";

// A generous ceiling that still refuses a pasted binary. cxxprobe's own
// limits are what actually govern judging.
const MAX_SOURCE_BYTES = 256_000;

export async function POST(request: Request) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const source = text(body.source);
  if (!source.trim()) {
    return NextResponse.json({ error: "Write some code before submitting." }, { status: 400 });
  }
  if (new TextEncoder().encode(source).length > MAX_SOURCE_BYTES) {
    return NextResponse.json({ error: "Source is too large." }, { status: 413 });
  }
  const contestUid = text(body.contest_uid);
  const label = text(body.problem_label);
  if (!contestUid || !label) {
    return NextResponse.json({ error: "Missing contest or problem." }, { status: 400 });
  }

  const refusal = await contestRefusal("submit", contestUid, subject);
  if (refusal) {
    return NextResponse.json({ error: errorMessage(refusal.data) }, { status: refusal.status });
  }

  const res = await callAmsApi(
    "POST",
    "/submissions",
    {
      contest_uid: contestUid,
      problem_label: label,
      language: body.language ?? "cpp",
      source,
    },
    subject,
  );
  if (!res.ok) {
    return NextResponse.json({ error: errorMessage(res.data) }, { status: res.status });
  }
  return NextResponse.json(res.data, { status: 202 });
}
