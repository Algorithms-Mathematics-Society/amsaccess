import { NextResponse } from "next/server";
import { callAmsApi, errorMessage } from "@/lib/server/amsApi";
import { readJsonObject, text } from "@/lib/server/body";
import { requireSubject } from "@/lib/server/session";

export async function POST(request: Request, ctx: { params: Promise<{ uid: string }> }) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { uid } = await ctx.params;

  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  if (!body.problem_version_uid) {
    return NextResponse.json({ error: "Pick a problem version." }, { status: 400 });
  }
  const label = text(body.label).trim().toUpperCase();
  if (!label) return NextResponse.json({ error: "Give the problem a label." }, { status: 400 });

  const res = await callAmsApi(
    "POST",
    `/contests/${encodeURIComponent(uid)}/problems`,
    {
      problem_version_uid: body.problem_version_uid,
      label,
      score: Number(body.score ?? 100),
      // Sent only when set: absent means the package's own limit.
      ...(body.custom_time_limit_ms == null
        ? {}
        : { custom_time_limit_ms: Number(body.custom_time_limit_ms) }),
      ...(body.custom_memory_limit_mb == null
        ? {}
        : { custom_memory_limit_mb: Number(body.custom_memory_limit_mb) }),
    },
    subject,
  );
  if (!res.ok) return NextResponse.json({ error: errorMessage(res.data) }, { status: res.status });
  return NextResponse.json(res.data);
}
