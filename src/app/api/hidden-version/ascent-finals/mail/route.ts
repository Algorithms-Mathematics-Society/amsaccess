import { NextRequest, NextResponse } from "next/server";
import { callAmsApi } from "@/lib/server/amsApi";
import { finalsDeskSubject, isFinalsDeskAuthenticated } from "@/lib/server/finalsDesk";
import { callPasses, deskUnauthorized, deskUnconfigured, type PassRow } from "@/lib/server/finalsDeskApi";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";
import { isTicketLinkConfigured, ticketUrl } from "@/lib/server/ticketLink";
import { FINALS_EVENT, TICKET_ROLE_LABEL } from "@/lib/tickets/pdf";

export const dynamic = "force-dynamic";

const TEMPLATE = "finals-ticket";

/** Where a mailed ticket link points. Behind a proxy the request's own origin
 *  is the deployment URL, not the public one, so an explicit value wins. */
function publicOrigin(request: NextRequest) {
  return process.env.FINALS_PUBLIC_ORIGIN ?? process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!(await isFinalsDeskAuthenticated())) return deskUnauthorized();
  const rl = await checkRequestRateLimitAsync(request, "adminWrite", ["finals-ticket-mail"]);
  if (rl.limited) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }
  if (!isTicketLinkConfigured()) {
    return NextResponse.json(
      { error: "Ticket links cannot be signed: FINALS_TICKET_SECRET is not set." },
      { status: 503 },
    );
  }

  const body = (await request.json().catch(() => null)) as { uids?: unknown } | null;
  const wanted = Array.isArray(body?.uids) ? body.uids.filter((u): u is string => typeof u === "string") : null;
  if (!wanted || wanted.length === 0) {
    return NextResponse.json({ error: "Choose who to mail." }, { status: 400 });
  }

  const listed = await callPasses<{ passes: (PassRow & { serial: number })[] }>("GET", "");
  if (!listed) return deskUnconfigured();
  if (!listed.ok) return NextResponse.json(listed.data, { status: listed.status });

  const chosen = listed.data.passes.filter((row) => wanted.includes(row.uid));
  const mailable = chosen.filter((row) => row.email);
  const skipped = chosen.filter((row) => !row.email).map((row) => row.display_name);
  if (mailable.length === 0) {
    return NextResponse.json(
      { error: "None of those have an email address.", skipped },
      { status: 400 },
    );
  }

  const origin = publicOrigin(request);
  const result = await callAmsApi<{ uid: string; total: number }>(
    "POST",
    "/mail/batches",
    {
      template_name: TEMPLATE,
      label: `Ascent finals tickets (${mailable.length})`,
      recipients: mailable.map((row) => ({
        email: row.email,
        name: row.display_name,
        variables: {
          display_name: row.display_name,
          first_name: row.display_name.trim().split(/\s+/)[0] || row.display_name,
          role_label: TICKET_ROLE_LABEL[row.role],
          ticket_code: row.code,
          ticket_serial: String(row.serial),
          ticket_url: ticketUrl(row.uid, origin),
          event_title: FINALS_EVENT.title,
          event_date: FINALS_EVENT.date,
          event_venue: FINALS_EVENT.venue ?? "",
        },
      })),
    },
    finalsDeskSubject(),
  );
  if (!result.ok) return NextResponse.json(result.data, { status: result.status });

  // Record who was mailed, one at a time: a failure to stamp must not look
  // like a failure to send, so the batch result is reported either way.
  const stamped: string[] = [];
  for (const row of mailable) {
    const marked = await callPasses("PATCH", `/${encodeURIComponent(row.uid)}`, {
      mark_ticket_sent: true,
    });
    if (marked?.ok) stamped.push(row.uid);
  }

  return NextResponse.json({
    batch: result.data,
    sent: mailable.length,
    stamped: stamped.length,
    skipped,
  });
}
