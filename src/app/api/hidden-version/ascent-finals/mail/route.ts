import { NextRequest, NextResponse } from "next/server";
import { readJsonObject } from "@/lib/server/body";
import { callAmsApi } from "@/lib/server/amsApi";
import { finalsDeskSubject, isFinalsDeskAuthenticated } from "@/lib/server/finalsDesk";
import { callPasses, deskUnauthorized, deskUnconfigured, type PassRow } from "@/lib/server/finalsDeskApi";
import { checkRequestRateLimitAsync } from "@/lib/server/rateLimit";
import { ticketEmail } from "@/lib/tickets/email";
import { FINALS_EVENT, renderTicket } from "@/lib/tickets/pdf";

export const dynamic = "force-dynamic";

// Rendering a PDF and handing it to SES, once per person. Twenty-eight of
// those do not fit in the default ten seconds.
export const maxDuration = 300;

type Pass = PassRow & { serial: number };

function fileNameFor(name: string) {
  const slug = name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  return `ascent-finals-ticket-${slug || "attendee"}.pdf`;
}

/** Render one ticket and send it, attached. Never throws: the caller is
 *  mailing a list, and one bad address must not stop the other twenty-seven. */
async function sendOne(person: Pass): Promise<{ uid: string; name: string; error?: string }> {
  try {
    const pdf = await renderTicket(
      { id: String(person.serial), name: person.display_name, role: person.role, code: person.code },
      FINALS_EVENT,
    );
    const message = ticketEmail(
      { id: String(person.serial), name: person.display_name, role: person.role },
      FINALS_EVENT,
    );
    const result = await callAmsApi<{ message_id?: string; detail?: string }>(
      "POST",
      "/mail/raw",
      {
        to_email: person.email,
        to_name: person.display_name,
        subject: message.subject,
        text: message.text,
        html: message.html,
        attachments: [
          {
            filename: fileNameFor(person.display_name),
            content_type: "application/pdf",
            content_base64: Buffer.from(pdf).toString("base64"),
          },
        ],
        tags: { purpose: "finals-ticket" },
      },
      finalsDeskSubject(),
    );
    if (!result.ok) {
      return { uid: person.uid, name: person.display_name, error: result.data?.detail ?? `HTTP ${result.status}` };
    }
    return { uid: person.uid, name: person.display_name };
  } catch (reason) {
    return {
      uid: person.uid,
      name: person.display_name,
      error: reason instanceof Error ? reason.message : "could not build the ticket",
    };
  }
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

  const body = await readJsonObject(request);
  const wanted = Array.isArray(body?.uids) ? body.uids.filter((u): u is string => typeof u === "string") : null;
  if (!wanted || wanted.length === 0) {
    return NextResponse.json({ error: "Choose who to mail." }, { status: 400 });
  }

  const listed = await callPasses<{ passes: Pass[] }>("GET", "");
  if (!listed) return deskUnconfigured();
  if (!listed.ok) return NextResponse.json(listed.data, { status: listed.status });

  const chosen = listed.data.passes.filter((row) => wanted.includes(row.uid));
  const mailable = chosen.filter((row) => row.email);
  const skipped = chosen.filter((row) => !row.email).map((row) => row.display_name);
  if (mailable.length === 0) {
    return NextResponse.json({ error: "None of those have an email address.", skipped }, { status: 400 });
  }

  // Serial, not Promise.all: SES has a per-second rate and a burst of
  // twenty-eight is the kind of thing that gets a sending domain throttled.
  const sent: string[] = [];
  const failed: { name: string; error: string }[] = [];
  for (const person of mailable) {
    const result = await sendOne(person);
    if (result.error) {
      failed.push({ name: result.name, error: result.error });
      continue;
    }
    sent.push(result.uid);
    // Stamp only what actually went. A row marked sent that never arrived is
    // worse than no stamp: nobody will think to look at it again.
    await callPasses("PATCH", `/${encodeURIComponent(result.uid)}`, { mark_ticket_sent: true });
  }

  return NextResponse.json({
    sent: sent.length,
    failed,
    skipped,
    attached: true,
  });
}
