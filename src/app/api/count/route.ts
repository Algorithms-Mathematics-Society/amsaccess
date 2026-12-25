import type { NextRequest } from "next/server";
import { readJsonObject, text } from "@/lib/server/body";
import { apiError, apiOk, apiRateLimited } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";
import { checkRequestRateLimit } from "@/lib/server/rateLimit";
import { addOne } from "@/lib/server/visitCounts";
import { isCounted } from "@/lib/visit-names";

export const dynamic = "force-dynamic";

const ROBOT = /bot|crawl|spider|slurp|preview|headless|lighthouse/i;

/** Adds one to a total of the public site. See visit-names.ts for the names. */
export async function POST(request: NextRequest) {
  // In memory: a count is not worth a second question to the store.
  const limited = checkRequestRateLimit(request, "count");
  if (limited.limited) return apiRateLimited(limited.retryAfter);

  const name = text((await readJsonObject(request))?.name);
  if (!isCounted(name)) return apiError("Unknown name.", 400, "BAD_REQUEST");
  if (ROBOT.test(request.headers.get("user-agent") ?? "")) return apiOk({ counted: false });

  try {
    return apiOk({ counted: await addOne(name) });
  } catch {
    logger.error("site_count_failed", { name });
    return apiError("Not counted.", 503, "SERVICE_UNAVAILABLE");
  }
}
