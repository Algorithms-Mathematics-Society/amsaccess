import { NextResponse } from "next/server";
import { fromAnotherSite } from "@/lib/server/otherSite";
import { SESSION_COOKIE } from "@/lib/server/session";

export async function POST(request: Request) {
  if (fromAnotherSite(request.headers)) return NextResponse.json({ error: "Sign out on this site." }, { status: 403 });
  const res = NextResponse.json({ ok: true });
  // Expire rather than delete: an expired cookie overwrites the old value in
  // the browser, where a delete can be ignored if the path does not match.
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
