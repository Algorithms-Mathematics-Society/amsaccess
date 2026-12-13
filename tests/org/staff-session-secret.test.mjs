import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

// AMS_SESSION_SECRET falls back to AMS_INTERNAL_API_SECRET when it is unset.
// Set to an empty or blank string it used to be taken as the key itself, and
// an HMAC under the empty string is one anybody can compute: knowing a staff
// subject was then enough to be that member of staff.
const nodeRequire = createRequire(import.meta.url);
function session(env) {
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
      readFileSync(new URL("../../src/lib/server/session.ts", import.meta.url), "utf8"),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
    ).outputText,
    context,
  );
  return context.exports;
}
const expiry = () => Math.floor(Date.now() / 1000) + 3600;
/** What an outsider can build when they guess the key. */
const forged = (subject, key) => {
  const payload = `${subject}.${expiry()}`;
  return `${payload}.${createHmac("sha256", key).update(payload).digest("base64url")}`;
};
const INTERNAL = "fixture-internal-secret";

test("a blank session secret is not a key: it is the unset case", () => {
  for (const blank of ["", " ", "\t \n"]) {
    const env = { AMS_SESSION_SECRET: blank, AMS_INTERNAL_API_SECRET: INTERNAL };
    const { mintSessionValue, readSessionValue } = session(env);
    // Forged under the blank value itself, and under the empty string.
    assert.equal(readSessionValue(forged("staff-sub", blank)), null, JSON.stringify(blank));
    assert.equal(readSessionValue(forged("staff-sub", "")), null, JSON.stringify(blank));
    // Signing and verifying use the same key an unset secret would use.
    const unset = session({ AMS_INTERNAL_API_SECRET: INTERNAL });
    assert.equal(unset.readSessionValue(mintSessionValue("staff-sub")), "staff-sub");
    assert.equal(readSessionValue(unset.mintSessionValue("staff-sub")), "staff-sub");
    assert.equal(readSessionValue(forged("staff-sub", INTERNAL)), "staff-sub");
  }
});

test("a configured secret round-trips and is the only key that verifies", () => {
  const env = { AMS_SESSION_SECRET: "fixture-session-secret", AMS_INTERNAL_API_SECRET: INTERNAL };
  const { mintSessionValue, readSessionValue } = session(env);
  assert.equal(readSessionValue(mintSessionValue("staff-sub")), "staff-sub");
  assert.equal(readSessionValue(forged("staff-sub", "fixture-session-secret")), "staff-sub");
  assert.equal(readSessionValue(forged("staff-sub", INTERNAL)), null);
  assert.equal(readSessionValue(forged("staff-sub", "")), null);
  // Not trimmed, not length-checked: a short secret with spaces is the key as written.
  const odd = session({ AMS_SESSION_SECRET: " k ", AMS_INTERNAL_API_SECRET: INTERNAL });
  assert.equal(odd.readSessionValue(forged("staff-sub", " k ")), "staff-sub");
  assert.equal(odd.readSessionValue(forged("staff-sub", "k")), null);
});

test("pinned: with the session secret unset the internal secret signs, as before", () => {
  const { mintSessionValue, readSessionValue } = session({ AMS_INTERNAL_API_SECRET: INTERNAL });
  const [subject, expires, signature] = mintSessionValue("staff-sub").split(".");
  assert.equal(
    signature,
    createHmac("sha256", INTERNAL).update(`${subject}.${expires}`).digest("base64url"),
  );
  assert.equal(readSessionValue(forged("staff-sub", INTERNAL)), "staff-sub");
  assert.equal(readSessionValue(forged("staff-sub", "")), null);
});

test("pinned: a blank session secret with no internal secret equals both unset", () => {
  // Both unset has always signed under the empty key (the API itself answers
  // 503 in that state). This change does not alter it, and a blank session
  // secret now lands on that same path instead of a path of its own.
  const both = session({});
  const blank = session({ AMS_SESSION_SECRET: "  " });
  assert.equal(
    both.readSessionValue(forged("staff-sub", "")),
    blank.readSessionValue(forged("staff-sub", "")),
  );
  assert.equal(blank.readSessionValue(forged("staff-sub", "  ")), null);
});
