import { NextRequest, NextResponse } from "next/server";
import { isFinalsDeskAuthenticated } from "@/lib/server/finalsDesk";
import { callPasses, deskUnconfigured, type PassRow } from "@/lib/server/finalsDeskApi";
import { verifyTicketLink } from "@/lib/server/ticketLink";
import { FINALS_EVENT, renderTicket } from "@/lib/tickets/pdf";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ uid: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const { uid } = await params;
  const token = request.nextUrl.searchParams.get("t") ?? "";

  // Two ways in: a volunteer at the desk, or the signed link that was mailed.
  const allowed = verifyTicketLink(uid, token) || (await isFinalsDeskAuthenticated());
  if (!allowed) {
    return NextResponse.json({ error: "This ticket link is not valid." }, { status: 403 });
  }

  const listed = await callPasses<{ passes: (PassRow & { serial: number })[] }>("GET", "");
  if (!listed) return deskUnconfigured();
  if (!listed.ok) return NextResponse.json(listed.data, { status: listed.status });

  const person = listed.data.passes.find((row) => row.uid === uid);
  if (!person) return NextResponse.json({ error: "No such ticket." }, { status: 404 });

  const pdf = await renderTicket(
    {
      id: String(person.serial),
      name: person.display_name,
      role: person.role,
      code: person.code,
    },
    FINALS_EVENT,
  );

  const filename = `ascent-finals-ticket-${person.display_name.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}.pdf`;
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      // inline: a phone opens it in the viewer rather than dumping it in Files,
      // which is what someone at a door actually wants.
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
