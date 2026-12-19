import { createHmac, timingSafeEqual } from "crypto";

/**
 * A ticket's own URL, signed so it can be opened without the desk login.
 *
 * AMS mail sends through an SES *template*, and a templated send cannot carry
 * an attachment -- only a raw MIME send can, and there is no raw path in
 * ams-api. So the ticket travels as a link rather than a PDF, and the link has
 * to work for someone who has never signed in to anything.
 *
 * The signature is there to stop the obvious walk: without it, anyone with one
 * ticket URL could change the uid and collect everyone else's name and code.
 * It is not a login -- whoever holds the link holds the ticket, which is
 * exactly what a ticket is.
 */

function secret() {
  return (
    process.env.FINALS_TICKET_SECRET ??
    process.env.AMS_SESSION_SECRET ??
    process.env.AMSADMIN_SESSION_SECRET ??
    ""
  );
}

export function isTicketLinkConfigured() {
  return secret() !== "";
}

export function signTicketLink(uid: string) {
  return createHmac("sha256", secret()).update(`ticket:${uid}`).digest("base64url").slice(0, 32);
}

export function verifyTicketLink(uid: string, token: string) {
  if (!secret() || !token) return false;
  const expected = Buffer.from(signTicketLink(uid));
  const given = Buffer.from(token);
  if (expected.length !== given.length) return false;
  return timingSafeEqual(expected, given);
}

/** The absolute URL a ticket is mailed as. */
export function ticketUrl(uid: string, origin: string) {
  return `${origin.replace(/\/$/, "")}/hidden-version/ascent-finals/ticket/${uid}?t=${signTicketLink(uid)}`;
}
