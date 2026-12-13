// Which storage origins the browser may send a package to, for the site CSP.
//
// A large Polygon package goes from the browser straight to the presigned S3
// POST that ams-api signs. ams-api uses a default boto3 client, so the URL is
// the bucket's virtual host on the global endpoint, and S3 may redirect a
// bucket outside us-east-1 to its regional host. Both are exact origins: the
// defaults below are what ams-api's own defaults produce (bucket
// ams-prod-objects, region ap-south-1).
//
// If the deployment's bucket or region differs, set AMS_OBJECT_STORE_ORIGINS
// at build time to the two origins for that bucket, space or comma separated:
//   https://<bucket>.s3.amazonaws.com https://<bucket>.s3.<region>.amazonaws.com
export const DEFAULT_OBJECT_STORE_ORIGINS = [
  "https://ams-prod-objects.s3.amazonaws.com",
  "https://ams-prod-objects.s3.ap-south-1.amazonaws.com",
];

/** One exact https origin on amazonaws.com, or null.
 *
 *  Strict on purpose. This string is pasted into connect-src, where a
 *  wildcard, a scheme-only source or a stray directive would let injected
 *  script send data to hosts nobody here runs.
 */
function exactOrigin(entry) {
  if (entry.includes("*")) return null;
  let url;
  try {
    url = new URL(entry);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port) return null;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.amazonaws\.com$/.test(url.hostname))
    return null;
  // Host only: no credentials, port, path, query or fragment. A bare
  // trailing slash is the same origin, so it is allowed.
  if (entry.toLowerCase().replace(/\/$/, "") !== url.origin) return null;
  return url.origin;
}

/** The origins to allow. Never throws: a bad value must not fail the build,
 *  it is dropped and reported, and with nothing usable the defaults apply. */
export function objectStoreOrigins(raw, warn = console.warn) {
  const entries = (raw ?? "").split(/[\s,]+/).filter(Boolean);
  if (entries.length === 0) return [...DEFAULT_OBJECT_STORE_ORIGINS];
  const kept = [];
  for (const entry of entries) {
    const origin = exactOrigin(entry);
    if (!origin) {
      warn(
        `AMS_OBJECT_STORE_ORIGINS: ignored ${JSON.stringify(entry)}. Each entry must be an exact https origin ending in .amazonaws.com, with no wildcard, port or path.`,
      );
    } else if (!kept.includes(origin)) kept.push(origin);
  }
  if (kept.length === 0) {
    warn(
      "AMS_OBJECT_STORE_ORIGINS: no usable entry, using the default bucket origins.",
    );
    return [...DEFAULT_OBJECT_STORE_ORIGINS];
  }
  return kept;
}
