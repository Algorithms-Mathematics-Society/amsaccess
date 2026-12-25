import { NextResponse } from "next/server";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";

/**
 * How often one of the public account forms may be sent, per email and per
 * address. Returns the refusal, or null when the request may go on.
 *
 * Cognito slows down guessing on one account by itself. It cannot see one
 * password tried on many accounts, or one visitor sending codes to many
 * people: every request reaches it from this website's own address.
 *
 * Forms that check the same thing name the same `form`, so a second page for
 * signing in is not a second allowance.
 */
export async function limitAccountForm(
  request: Request,
  form: "sign-in" | "sign-up" | "send-code" | "enter-code",
  email: string,
): Promise<NextResponse | null> {
  const checks = await Promise.all([
    checkRequestRateLimitAsync(request, "accountAddress", [form]),
    checkRequestRateLimitAsync(request, "accountEmail", [
      form,
      email.slice(0, 320),
    ]),
  ]);
  const waits = checks.filter((check) => check.limited).map((check) => check.retryAfter);
  if (waits.length === 0) return null;
  return NextResponse.json(
    { error: "Too many attempts. Try again shortly.", code: "RATE_LIMITED" },
    { status: 429, headers: { "Retry-After": String(Math.max(...waits)) } },
  );
}
