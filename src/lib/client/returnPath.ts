/**
 * The page the address of the sign-in page asks to return to. The server never
 * sees the part after `#`, which says which tab of a contest was open: the
 * browser carries it over a redirect by itself.
 */
export function pageAfterSignIn(
  address: { search: string; hash: string },
  fallback: string,
): string {
  const next = new URLSearchParams(address.search).get("next");
  return returnPath(
    next && !next.includes("#") ? next + address.hash : next,
    fallback,
  );
}

/**
 * Where to go after signing in: `next` when it is a page on this site, or
 * `fallback`.
 *
 * `next` is read from the address bar, so anybody can write it. The URL parser
 * decides, not a look at the first characters: a browser reads `//host`,
 * `/\host` and a slash, a tab and a slash as another site. The parsed path is
 * checked again because removing dot segments can leave it starting with `//`.
 */
export function returnPath(next: string | null, fallback: string): string {
  if (!next?.startsWith("/")) return fallback;
  const here = "https://here.invalid";
  try {
    const url = new URL(next, here);
    if (url.origin !== here || url.pathname.startsWith("//")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
