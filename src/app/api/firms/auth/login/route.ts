import { NextResponse } from "next/server";
import { limitAccountForm } from "@/lib/server/accountLimit";
import { readJsonObject, text } from "@/lib/server/body";
import { signIn, AuthError } from "@/lib/server/cognito";
import { firmUserForSubject } from "@/lib/server/firmsAuth";
import { mintSessionValue, sessionCookieOptions, SESSION_COOKIE } from "@/lib/server/session";

export async function POST(request: Request) {
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  const email = text(body.email).trim().toLowerCase();
  const password = text(body.password);
  if (!email || !password) return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });

  const limited = await limitAccountForm(request, "sign-in", email);
  if (limited) return limited;

  try {
    const claims = await signIn(email, password);
    const access = await firmUserForSubject(claims.subject);
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    const response = NextResponse.json({ user: access.user });
    response.cookies.set(SESSION_COOKIE, mintSessionValue(claims.subject), sessionCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Could not sign you in." }, { status: 502 });
  }
}
