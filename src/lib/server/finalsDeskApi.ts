import { NextResponse } from "next/server";
import { callAmsApi } from "@/lib/server/amsApi";
import { finalsContestUid, finalsDeskSubject, isFinalsDeskReady } from "@/lib/server/finalsDesk";

export const deskUnauthorized = () =>
  NextResponse.json({ error: "Desk sign-in required." }, { status: 401 });

export const deskUnconfigured = () =>
  NextResponse.json(
    {
      error:
        "The finals desk is not configured on this deployment. Set FINALS_DESK_USER, FINALS_DESK_PASSWORD and FINALS_DESK_SUBJECT.",
    },
    { status: 503 },
  );

/** Call a pass route on the finale contest as the configured staff subject. */
export async function callPasses<T = unknown>(
  method: string,
  suffix: string,
  body: Record<string, unknown> | null = null,
) {
  if (!isFinalsDeskReady()) return null;
  return callAmsApi<T>(
    method,
    `/contests/${finalsContestUid()}/passes${suffix}`,
    body,
    finalsDeskSubject(),
  );
}

export type PassRow = {
  uid: string;
  display_name: string;
  email: string | null;
  role: "finalist" | "attendee";
  code: string;
  arrived_at: string | null;
  arrived_by: string | null;
  goodies_at: string | null;
  goodies_by: string | null;
  ticket_sent_at: string | null;
};
