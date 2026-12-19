import test from "node:test";
import assert from "node:assert/strict";
import config from "../next.config.mjs";

/**
 * The desk is a camera pointed at tickets. The site-wide header disables the
 * camera with an empty allowlist -- which does not prompt, it simply refuses,
 * so the failure looks like a broken button rather than a blocked permission.
 *
 * These assert the one exception survives, and that it stays an exception.
 */

const DESK = "/hidden-version/ascent-finals";

function policiesFor(rules, source) {
  return rules
    .filter((rule) => rule.source === source)
    .flatMap((rule) => rule.headers)
    .filter((header) => header.key === "Permissions-Policy")
    .map((header) => header.value);
}

/** The last matching rule wins, which is what next.config relies on. */
function effectivePolicy(rules, source) {
  const found = policiesFor(rules, source);
  return found.at(-1);
}

test("the desk may open a camera", async () => {
  const rules = await config.headers();
  for (const source of [DESK, `${DESK}/:path*`]) {
    const policy = effectivePolicy(rules, source);
    assert.ok(policy, `no Permissions-Policy rule for ${source}`);
    assert.match(policy, /camera=\(self\)/, `${source} must allow its own camera`);
  }
});

test("the camera rule comes after the catch-all, or it is overwritten", async () => {
  const rules = await config.headers();
  const indexOf = (predicate) => rules.findIndex(predicate);
  const catchAll = indexOf(
    (rule) => rule.source === "/:path*" && rule.headers.some((h) => h.key === "Permissions-Policy"),
  );
  const desk = indexOf(
    (rule) => rule.source === DESK && rule.headers.some((h) => h.key === "Permissions-Policy"),
  );
  assert.ok(catchAll !== -1, "the site-wide Permissions-Policy went missing");
  assert.ok(desk > catchAll, "the desk rule must come after the catch-all to replace it");
});

test("every other page still has its camera disabled", async () => {
  const rules = await config.headers();
  const siteWide = effectivePolicy(rules, "/:path*");
  assert.match(siteWide, /camera=\(\)/, "the default must remain an empty camera allowlist");
  // Nothing outside the desk may have opened one.
  const opened = rules
    .filter((rule) => rule.headers.some((h) => h.key === "Permissions-Policy" && /camera=\(self\)/.test(h.value)))
    .map((rule) => rule.source);
  assert.deepEqual(opened.sort(), [DESK, `${DESK}/:path*`].sort());
});

test("microphone, geolocation and payment stay shut everywhere", async () => {
  const rules = await config.headers();
  for (const rule of rules) {
    for (const header of rule.headers) {
      if (header.key !== "Permissions-Policy") continue;
      for (const feature of ["microphone", "geolocation", "payment"]) {
        assert.match(
          header.value,
          new RegExp(`${feature}=\\(\\)`),
          `${rule.source} must keep ${feature} disabled`,
        );
      }
    }
  }
});
