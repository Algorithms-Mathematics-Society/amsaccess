import { NextResponse } from "next/server";
import { limitAccountForm } from "@/lib/server/accountLimit";
import { readJsonObject, text } from "@/lib/server/body";
import { signUp, AuthError } from "@/lib/server/cognito";

export async function POST(request: Request) {
  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const email = text(body.email).trim().toLowerCase();
  const password = text(body.password);
  if (!email.includes("@")) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  // Cognito enforces the real policy; this only avoids a round trip for the
  // most common mistake.
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters." },
      { status: 400 },
    );
  }

  const limited = await limitAccountForm(request, "sign-up", email);
  if (limited) return limited;

  try {
    const { confirmed } = await signUp(email, password, text(body.display_name).trim());
    return NextResponse.json({ confirmed, email }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: "Could not create the account." }, { status: 502 });
  }
}
