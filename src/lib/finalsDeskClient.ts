/** Browser-side helpers for the finals desk. No secrets: the session is a cookie. */

export const DESK_API = "/api/hidden-version/ascent-finals";

export type DeskRole = "finalist" | "attendee";
export type ScanStep = "arrived" | "goodies";

export const STEP_LABEL: Record<ScanStep, string> = {
  arrived: "Arrived",
  goodies: "Goodies",
};

export const ROLE_LABEL: Record<DeskRole, string> = {
  finalist: "Finale participant",
  attendee: "Attendee",
};

export function roleLabel(role: string) {
  return ROLE_LABEL[role as DeskRole] ?? role;
}

export type DeskPass = {
  uid: string;
  serial: number;
  display_name: string;
  email: string | null;
  role: DeskRole;
  code: string;
  arrived_at: string | null;
  arrived_by: string | null;
  goodies_at: string | null;
  goodies_by: string | null;
  ticket_sent_at: string | null;
};

export type DeskCounts = {
  total: number;
  finalists: number;
  attendees: number;
  arrived: number;
  goodies: number;
  no_email: number;
};

/**
 * The code alphabet, mirrored from the server.
 *
 * Mirrored rather than imported because the server module is Python: if the
 * two ever disagree the symptom is a ticket the camera sees and the page
 * refuses, so the alphabet is written out here where it can be compared by eye.
 * No I, O, 0 or 1 -- a code gets read aloud across a noisy hall.
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 10;

/** Strips the display hyphen and anything a keyboard added. Null if it is not a code. */
export function normaliseCode(value: string): string | null {
  if (value.length > 64) return null; // A QR holding a URL is not a ticket.
  const cleaned = Array.from(value.trim().toUpperCase())
    .filter((c) => ALPHABET.includes(c))
    .join("");
  return cleaned.length === CODE_LENGTH ? cleaned : null;
}

export function displayCode(code: string) {
  const bare = code.replace(/-/g, "");
  if (bare.length !== CODE_LENGTH) return code;
  return `${bare.slice(0, 5)}-${bare.slice(5)}`;
}

/** A timestamp as the desk reads it: Indian time, to the minute. */
export function istTime(iso: string | null) {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return at.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

export type DeskReply = { ok: boolean; status: number; body: Record<string, unknown> };

/** One fetch shape for the whole desk, so no caller has to remember to catch. */
export async function deskRequest(
  method: string,
  url: string,
  body?: Record<string, unknown>,
): Promise<DeskReply | null> {
  try {
    const response = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    if (response.status === 204) return { ok: true, status: 204, body: {} };
    const parsed = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: response.ok, status: response.status, body: parsed };
  } catch {
    // A phone in a basement lecture hall loses signal mid-scan. The caller
    // shows "no answer" rather than a stack trace.
    return null;
  }
}

export function errorFrom(reply: DeskReply | null, fallback: string) {
  if (!reply) return "No answer from the server. Check the signal and try again.";
  const body = reply.body as { detail?: unknown; error?: unknown };
  if (typeof body.detail === "string") return body.detail;
  if (typeof body.error === "string") return body.error;
  return fallback;
}
