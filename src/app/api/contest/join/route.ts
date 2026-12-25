import { NextResponse } from "next/server";
import { errorMessage } from "@/lib/server/amsApi";
import { readJsonObject, text } from "@/lib/server/body";
import { callForContests } from "@/lib/server/contestAccess";
import { requireSubject } from "@/lib/server/session";

export async function POST(request: Request) {
  const subject = await requireSubject();
  if (!subject) {
    return NextResponse.json({ error: "Sign in to join a contest." }, { status: 401 });
  }

  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const code = text(body.code).trim();
  if (!code) {
    return NextResponse.json({ error: "Enter a contest code." }, { status: 400 });
  }

  const res = await callForContests("POST", "/contests/join", { code }, subject);
  if (!res.ok) {
    return NextResponse.json({ error: errorMessage(res.data) }, { status: res.status });
  }
  return NextResponse.json(res.data);
}
