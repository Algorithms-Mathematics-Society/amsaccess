import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

// A statement image comes out of an uploaded package and is served from the
// console's own origin. A Polygon package may carry an SVG, and an SVG opened
// as a document (Open image in new tab) runs its scripts with the staff
// session. The proxy must hand every asset over inert.
const code = ts.transpileModule(
  readFileSync(
    new URL("../../src/lib/server/amsApi.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;

async function asset(contentType, body = "bytes") {
  class NextResponse extends Response {}
  const context = {
    exports: {},
    fetch: async () =>
      new Response(body, {
        headers: contentType ? { "content-type": contentType } : {},
      }),
    AbortController,
    process: {
      env: {
        AMS_INTERNAL_API_SECRET: "fixture-only",
        AMS_API_URL: "https://api.invalid",
      },
    },
    crypto: { randomUUID: () => "fixture-request-id" },
    setTimeout: () => 1,
    clearTimeout: () => {},
    require: () => ({ NextResponse }),
  };
  vm.runInNewContext(code, context);
  return context.exports.binaryFromAmsApi("/problems/p/versions/v/assets/a", "staff");
}

const attachment = (response) =>
  /^attachment/.test(response.headers.get("content-disposition") ?? "");

test("an SVG stays an image for <img> and is a download when opened", async () => {
  const response = await asset(
    "image/svg+xml",
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/svg+xml");
  assert.equal(attachment(response), true);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("raster images keep their type and open in place", async () => {
  for (const type of ["image/png", "image/jpeg", "image/gif", "image/webp"]) {
    const response = await asset(type);
    assert.equal(response.headers.get("content-type"), type);
    assert.equal(attachment(response), false, type);
  }
});

test("anything that is not an image is downloaded, never rendered", async () => {
  for (const type of ["text/html; charset=utf-8", "application/xhtml+xml", "text/javascript", null]) {
    const response = await asset(type, "<script>alert(1)</script>");
    assert.equal(response.headers.get("content-type"), "application/octet-stream", String(type));
    assert.equal(attachment(response), true, String(type));
  }
});

// A CSP set by the handler is replaced by the site-wide rule in
// next.config.mjs (checked against the built app), so the policy that makes
// an asset inert has to be a later rule there for the asset path.
test("the asset path swaps the page CSP for a sandbox", async () => {
  const { default: nextConfig } = await import("../../next.config.mjs");
  const rules = await nextConfig.headers();
  const page = rules.findIndex((rule) => rule.source === "/:path*");
  const assetRule = rules.findIndex(
    (rule) =>
      rule.source ===
      "/api/org/problems/:uid/versions/:versionUid/assets/:sha256",
  );
  assert.ok(page >= 0 && assetRule > page, "the asset rule must come later");
  const csp = rules[assetRule].headers.find(
    (header) => header.key === "Content-Security-Policy",
  ).value;
  const directives = csp.split(";").map((part) => part.trim());
  assert.ok(directives.includes("sandbox"));
  assert.ok(directives.includes("default-src 'none'"));
  assert.doesNotMatch(csp, /script-src|unsafe-eval/);
});
