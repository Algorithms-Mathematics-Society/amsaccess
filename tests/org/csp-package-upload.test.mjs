import test from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../../next.config.mjs";

// A large Polygon package is sent by the browser straight to the presigned
// S3 POST that ams-api signs. With ams-api's defaults (bucket
// ams-prod-objects, region ap-south-1, a default boto3 client) that URL is
// the bucket's global virtual host, and S3 may redirect to the regional one.
// The site's CSP must let exactly those origins through and no other AWS
// host: a wildcard would let injected script post to any bucket or endpoint
// anybody runs on AWS.
const GLOBAL = "https://ams-prod-objects.s3.amazonaws.com";
const REGIONAL = "https://ams-prod-objects.s3.ap-south-1.amazonaws.com";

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

test("by default the page may reach the ams-api bucket and no other AWS host", async () => {
  const sources = await connectSources();
  assert.ok(sources.includes(GLOBAL) && sources.includes(REGIONAL));
  assert.equal(allows(sources, `${GLOBAL}/`), true);
  assert.equal(allows(sources, `${REGIONAL}/`), true);
  for (const url of [
    "https://someone-else.s3.amazonaws.com/",
    "https://abc123.execute-api.us-east-1.amazonaws.com/collect",
    "https://ams-prod-objects.s3.eu-west-1.amazonaws.com/",
  ])
    assert.equal(allows(sources, url), false, url);
  assert.ok(!sources.some((source) => /\*\.amazonaws\.com/.test(source)));
});

test("the policy stays an allowlist", async () => {
  const sources = await connectSources();
  assert.ok(sources.includes("'self'"));
  assert.ok(!sources.includes("*") && !sources.includes("https:"));
  assert.equal(allows(sources, "https://collector.example.net/"), false);
});

test("AMS_OBJECT_STORE_ORIGINS replaces the default with exact origins", async () => {
  const { objectStoreOrigins, DEFAULT_OBJECT_STORE_ORIGINS } = await import(
    "../../scripts/object-store-origins.mjs"
  );
  const quiet = () => {};
  assert.deepEqual(DEFAULT_OBJECT_STORE_ORIGINS, [GLOBAL, REGIONAL]);
  for (const unset of [undefined, "", "   "])
    assert.deepEqual(objectStoreOrigins(unset, quiet), [GLOBAL, REGIONAL]);
  // Space or comma separated; a bare trailing slash is not a path.
  assert.deepEqual(
    objectStoreOrigins(
      "https://ams-staging.s3.amazonaws.com, https://ams-staging.s3.eu-west-1.amazonaws.com/\nhttps://ams-staging.s3.amazonaws.com",
      quiet,
    ),
    [
      "https://ams-staging.s3.amazonaws.com",
      "https://ams-staging.s3.eu-west-1.amazonaws.com",
    ],
  );
});

test("entries that would widen the policy are dropped with a warning, never thrown", async () => {
  const { objectStoreOrigins } = await import(
    "../../scripts/object-store-origins.mjs"
  );
  const rejected = [
    "https://*.amazonaws.com",
    "https://*.s3.amazonaws.com",
    "http://ams-prod-objects.s3.amazonaws.com",
    "https://ams-prod-objects.s3.amazonaws.com/uploads",
    "https://ams-prod-objects.s3.amazonaws.com?x=1",
    "https://ams-prod-objects.s3.amazonaws.com:8443",
    "https://user@ams-prod-objects.s3.amazonaws.com",
    "https://collector.example.net",
    "https://amazonaws.com",
    "https://evilamazonaws.com",
    "https://ams.amazonaws.com.example.net",
    "ams-prod-objects.s3.amazonaws.com",
    "'unsafe-inline'",
    "https:",
    "*",
    "https://a.amazonaws.com;script-src",
  ];
  for (const entry of rejected) {
    const warnings = [];
    const kept = objectStoreOrigins(
      `${entry} https://ams-staging.s3.amazonaws.com`,
      (message) => warnings.push(message),
    );
    assert.deepEqual(kept, ["https://ams-staging.s3.amazonaws.com"], entry);
    assert.equal(warnings.length, 1, entry);
  }
  // Nothing usable left: the default, not an empty allowlist or a throw.
  const warnings = [];
  assert.deepEqual(
    objectStoreOrigins("https://*.amazonaws.com", (m) => warnings.push(m)),
    [GLOBAL, REGIONAL],
  );
  assert.equal(warnings.length, 2);
});
