import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

// The finalist cookie and the staff cookie are signed with the same key.
// What keeps a finalist from holding a staff session is that neither value
// verifies as the other, and that nothing verifies at all without a key.
const nodeRequire = createRequire(import.meta.url);
function load(file, env) {
  const context = {
    exports: {},
    Buffer,
    process: { env },
    require(name) {
      if (name === "crypto") return nodeRequire("node:crypto");
      if (name === "next/headers")
        return { cookies: async () => ({ get: () => undefined }) };
      throw Error(name);
    },
  };
  vm.runInNewContext(
    ts.transpileModule(
      readFileSync(new URL(`../../src/lib/server/${file}`, import.meta.url), "utf8"),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
    ).outputText,
    context,
  );
  return context.exports;
}
const finalist = { uid: "u-41", loginId: "ams-0412", displayName: "A Finalist" };

test("a finalist cookie round-trips, and is not a staff session", () => {
  const env = { AMS_INTERNAL_API_SECRET: "fixture-only" };
  const finals = load("finalsSession.ts", env);
  const staff = load("session.ts", env);
  const value = finals.mintFinalistValue(finalist);
  assert.equal(finals.readFinalistValue(value).loginId, "ams-0412");
  // Copied into the staff cookie, it must not name a subject.
  assert.equal(staff.readSessionValue(value), null);
  // And a staff value is not a finalist, whatever its subject decodes to.
  const subject = Buffer.from(JSON.stringify(finalist)).toString("base64url");
  assert.equal(finals.readFinalistValue(staff.mintSessionValue(subject)), null);
});

test("without a signing key nobody is a finalist", () => {
  for (const env of [{}, { AMS_SESSION_SECRET: "" }, { AMS_SESSION_SECRET: "", AMS_INTERNAL_API_SECRET: "" }]) {
    const finals = load("finalsSession.ts", env);
    // What anyone can compute when the key is the empty string.
    const forged = load("finalsSession.ts", { AMS_SESSION_SECRET: "" });
    let value = null;
    try {
      value = forged.mintFinalistValue(finalist);
    } catch {
      // Refusing to mint is the other half of the same guarantee.
    }
    if (value !== null) assert.equal(finals.readFinalistValue(value), null);
    assert.throws(() => finals.mintFinalistValue(finalist));
  }
});

test("an empty session secret falls back to the internal one instead of signing with nothing", () => {
  const fallback = load("finalsSession.ts", { AMS_SESSION_SECRET: "", AMS_INTERNAL_API_SECRET: "fixture-only" });
  const direct = load("finalsSession.ts", { AMS_INTERNAL_API_SECRET: "fixture-only" });
  assert.equal(direct.readFinalistValue(fallback.mintFinalistValue(finalist)).uid, "u-41");
});
