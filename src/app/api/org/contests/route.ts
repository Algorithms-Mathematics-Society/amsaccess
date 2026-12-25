import { NextResponse } from "next/server";
import { callAmsApi, errorMessage } from "@/lib/server/amsApi";
import { readJsonObject } from "@/lib/server/body";
import { callForContests } from "@/lib/server/contestAccess";
import { TITLE_NEEDS_LATIN } from "@/lib/client/contestSettings.ts";
import { requireSubject } from "@/lib/server/session";

export async function GET(request: Request) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  // Archived contests are off the list by default, and fetched only when the
  // page explicitly asks — otherwise filing one would achieve nothing.
  const archived = new URL(request.url).searchParams.get("archived") === "1";
  const res = await callForContests(
    "GET",
    archived ? "/contests?include_archived=true" : "/contests",
    null,
    subject,
  );
  if (!res.ok) return NextResponse.json({ error: errorMessage(res.data) }, { status: res.status });
  return NextResponse.json(res.data);
}

export async function POST(request: Request) {
  const subject = await requireSubject();
  if (!subject) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const body = await readJsonObject(request);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const title = String(body.title ?? "").trim();
  if (!title) return NextResponse.json({ error: "Give the contest a title." }, { status: 400 });

  const slug =
    String(body.slug ?? "").trim() ||
    title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 160);

  if (!slug) return NextResponse.json({ error: TITLE_NEEDS_LATIN }, { status: 400 });

  const startsAt = String(body.starts_at ?? "");
  const endsAt = String(body.ends_at ?? "");
  if (!startsAt || !endsAt) {
    return NextResponse.json({ error: "Set a start and end time." }, { status: 400 });
  }
  // Caught here as well as in the API: the browser is where it is fixable,
  // and a contest that ends before it starts is never a typo worth storing.
  if (new Date(endsAt) <= new Date(startsAt)) {
    return NextResponse.json({ error: "The contest must end after it starts." }, { status: 400 });
  }

  const res = await callAmsApi(
    "POST",
    "/contests",
    {
      title,
      slug,
      starts_at: startsAt,
      ends_at: endsAt,
      description: String(body.description ?? ""),
      visibility: String(body.visibility ?? "invite_only"),
      freeze_minutes_before_end: Number(body.freeze_minutes_before_end ?? 0),
      is_practice: Boolean(body.is_practice ?? false),
      // Absent or 0 means "size it from the roster", which is the default
      // and the right answer almost always. Only a positive number pins it.
      judge_instances:
        Number(body.judge_instances ?? 0) > 0 ? Number(body.judge_instances) : null,
      // The headcount staff expect, which lets the fleet be warmed before
      // the roster is imported. Same convention: 0 or absent means "no
      // estimate", and the roster is then the only number.
      expected_candidates:
        Number(body.expected_candidates ?? 0) > 0 ? Number(body.expected_candidates) : null,
      // Format and languages. The API validates both; "ams" keeps the
      // original scoring, so a form that sends nothing changes nothing.
      scoring_mode: ["ams", "icpc", "ioi"].includes(String(body.scoring_mode))
        ? String(body.scoring_mode)
        : "ams",
      penalty_minutes: Number.isFinite(Number(body.penalty_minutes))
        ? Math.max(0, Math.round(Number(body.penalty_minutes ?? 20)))
        : 20,
      languages:
        Array.isArray(body.languages) && body.languages.length > 0
          ? body.languages.map(String)
          : null,
    },
    subject,
  );
  if (!res.ok) return NextResponse.json({ error: errorMessage(res.data) }, { status: res.status });
  return NextResponse.json(res.data, { status: 201 });
}
