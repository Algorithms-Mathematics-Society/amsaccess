import { Redis } from "@upstash/redis";
import { sharedStore } from "@/lib/server/upstash";

/**
 * Totals of the public site: one hash for each day in India, name to number.
 * Nothing about a visitor is kept.
 */
const KEEP_SECONDS = 400 * 24 * 60 * 60;
const TIMEOUT_MS = 1_500;

const key = (day: string) => `site_counts:${day}`;

/** The last `days` days in India, newest first, as 2026-12-25. */
export function lastDays(days: number, now = Date.now()): string[] {
  const india = now + 5.5 * 60 * 60 * 1000;
  return Array.from({ length: days }, (_, ago) =>
    new Date(india - ago * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
}

function store(): Redis | null {
  // A preview of the site must not add to the numbers of the real one.
  const { VERCEL_ENV } = process.env;
  if (VERCEL_ENV && VERCEL_ENV !== "production") return null;
  const settings = sharedStore();
  return (
    settings &&
    new Redis({ ...settings, retry: false, signal: () => AbortSignal.timeout(TIMEOUT_MS) })
  );
}

/** False when there is no store to count in. Throws when it does not answer. */
export async function addOne(name: string): Promise<boolean> {
  const redis = store();
  if (!redis) return false;
  const [today] = lastDays(1);
  const answer = await redis
    .pipeline()
    .hincrby(key(today), name, 1)
    .expire(key(today), KEEP_SECONDS)
    .exec<unknown[]>();
  // A request that ran out of time comes back as text instead of an error.
  if (!Array.isArray(answer) || typeof answer[0] !== "number") throw new Error("not counted");
  return true;
}

export type DayCounts = { day: string; counts: Record<string, number> };

/** Newest day first, or null when there is no store. */
export async function readCounts(days: number): Promise<DayCounts[] | null> {
  const redis = store();
  if (!redis) return null;
  const wanted = lastDays(days);
  const pipeline = redis.pipeline();
  wanted.forEach((day) => pipeline.hgetall(key(day)));
  const found = await pipeline.exec<(Record<string, number> | null)[]>();
  if (!Array.isArray(found)) throw new Error("not read");
  return wanted.map((day, index) => ({ day, counts: found[index] ?? {} }));
}
