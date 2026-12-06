import { NextRequest, NextResponse } from "next/server";
import { isAmsAdminAuthenticated } from "@/lib/server/amsAdmin";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";
import { getEligible, normalizeEmails, setEligible } from "@/lib/server/interviewStore";

export const dynamic = "force-dynamic";

const unauthorized = () => NextResponse.json({ error: "Admin sign-in required." }, { status: 401 });

export async function GET() {
  if (!(await isAmsAdminAuthenticated())) return unauthorized();
  return NextResponse.json({ emails: await getEligible() });
}

export async function POST(request: NextRequest) {
  if (!(await isAmsAdminAuthenticated())) return unauthorized();
  const rl = await checkRequestRateLimitAsync(request, "adminWrite", ["finals-eligible"]);
  if (rl.limited) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }
  const body = (await request.json().catch(() => null)) as { emails?: unknown; text?: unknown } | null;
  const raw = Array.isArray(body?.emails)
    ? body.emails
    : typeof body?.text === "string"
      ? body.text.split(/[\s,;]+/)
      : null;
  if (!raw) return NextResponse.json({ error: "Provide emails (array) or text." }, { status: 400 });
  const emails = normalizeEmails(raw);
  await setEligible(emails);
  return NextResponse.json({ ok: true, count: emails.length });
}
