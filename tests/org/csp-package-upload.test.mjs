import test from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../../next.config.mjs";

// A large Polygon package is sent by the browser straight to the presigned
// S3 POST that ams-api signs (boto3: the bucket's virtual-hosted endpoint,
// global or regional). The site's own CSP decides whether that request may
// leave the page at all; when it may not, the setter is told "The upload was
// interrupted. Check your connection and retry." and no retry can succeed.
async function connectSources() {
  const rules = await nextConfig.headers();
  const everywhere = rules.find((rule) => rule.source === "/:path*");
  const csp = everywhere.headers.find(
    (header) => header.key === "Content-Security-Policy",
  ).value;
  const directive = csp
    .split(";")
    .map((part) => part.trim().split(/\s+/))
    .find(([name]) => name === "connect-src");
  return directive.slice(1);
}

/** CSP host-source matching, for the https sources this policy uses. */
function allows(sources, url) {
  const { protocol, hostname } = new URL(url);
  return sources.some((source) => {
    const match = /^(https|wss):\/\/(\*\.)?([^/:]+)$/.exec(source);
    if (!match || `${match[1]}:` !== protocol) return false;
    return match[2]
      ? hostname.endsWith(`.${match[3]}`)
      : hostname === match[3];
  });
}

test("the page may send a package to the presigned S3 POST", async () => {
  const sources = await connectSources();
  for (const url of [
    "https://ams-packages.s3.amazonaws.com/",
    "https://ams-packages.s3.ap-south-1.amazonaws.com/",
  ])
    assert.equal(allows(sources, url), true, url);
});

test("the policy stays an allowlist", async () => {
  const sources = await connectSources();
  assert.ok(sources.includes("'self'"));
  assert.ok(!sources.includes("*") && !sources.includes("https:"));
  assert.equal(allows(sources, "https://collector.example.net/"), false);
});
