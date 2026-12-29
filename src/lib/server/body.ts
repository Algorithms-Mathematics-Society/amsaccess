import { fromAnotherSite } from "./otherSite.ts";

/**
 * The JSON object a request carries, or null when it carries anything else or
 * a page of another site sent it.
 *
 * `null`, a list and a bare word are all valid JSON, and reading a field of
 * the first one throws. What the fields hold is still up to the sender: use
 * `text` and `list` for the ones a route works on.
 */
export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | null> {
  if (fromAnotherSite(request.headers)) return null;
  const body: unknown = await request.json().catch(() => null);
  return body !== null && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
}

/** A field as text; empty when it is missing or something else. */
export const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

/** The texts of a list, without empty ones; none when it is no list. */
export const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(text).filter(Boolean) : [];
