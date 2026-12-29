/**
 * Whether a page of another site made a request.
 *
 * The browser already keeps the sign-in cookies back then (SameSite). This is
 * the site's own check of the same thing. Every sign-in cookie (ownCookie.ts),
 * every JSON body (body.ts) and signing out pass it.
 */
export function fromAnotherSite(given: Pick<Headers, "get">): boolean {
  // Written by the browser; no page can set it.
  if (given.get("sec-fetch-site") === "same-origin") return false;
  // Sent with everything that changes something, also by browsers without the
  // header above. A link from elsewhere has none: it only opens a page.
  const origin = given.get("origin");
  if (!origin) return false;
  // "null", from a page that hides where it is, is no address.
  if (!URL.canParse(origin)) return true;
  const { host } = new URL(origin);
  return !["x-forwarded-host", "host"].some((name) => given.get(name)?.toLowerCase() === host);
}
