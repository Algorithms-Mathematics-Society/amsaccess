import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import {
  codeGroups,
  parseSignInCode,
  signInCodeProblem,
  timeLeft,
} from "../../src/lib/client/signInCode.ts";
import { signedInCount } from "../../src/lib/client/rosterViews.ts";

const read = (path) =>
  readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
class NextResponse extends Response {
  static json(data, init) {
    return new NextResponse(JSON.stringify(data), init);
  }
}
const logged = [];
function load(path, modules, globals = {}) {
  const log = (...args) => logged.push(args);
  const context = {
    exports: {}, Response, ReadableStream, TextEncoder, crypto, AbortController,
    DOMException, setTimeout, clearTimeout,
    console: { log, info: log, warn: log, error: log, debug: log },
    process: { env: { AMS_INTERNAL_API_SECRET: "x", AMS_API_URL: "http://api.test" } },
    require(name) {
      if (name === "next/server") return { NextResponse };
      if (name in modules) return modules[name];
      throw Error(name);
    },
    ...globals,
  };
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, context);
  return context.exports;
}

/** The real route over the real API client; only the network is replaced. */
function route(upstream, subject = "staff") {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, ...options });
    return upstream();
  };
  const { POST } = load(
    "app/api/org/contests/[uid]/participants/[loginId]/sign-in-code/route.ts",
    {
      "@/lib/server/session": { requireSubject: async () => subject },
      "@/lib/server/amsApi": load("lib/server/amsApi.ts", {}, { fetch }),
    },
  );
  const send = (loginId = "cand@1") =>
    POST(new Request("http://portal.test/", { method: "POST" }), {
      params: Promise.resolve({ uid: "contest", loginId }),
    });
  return { calls, send };
}
const issued = { code: "0482135796", expires_at: "2026-12-23T10:15:00Z" };

test("the route passes one POST through as the signed-in person and is never stored", async () => {
  const { calls, send } = route(() => Response.json(issued, { status: 201 }));
  const res = await send();
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), issued);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "POST");
  assert.equal(
    calls[0].url,
    "http://api.test/contests/contest/participants/cand%401/sign-in-code",
  );
  assert.equal(calls[0].headers["X-Auth-Subject"], "staff");
  assert.deepEqual(logged, [], "nothing is logged");
});

test("nobody signed in is refused before the API is asked", async () => {
  const { calls, send } = route(() => Response.json(issued), null);
  const res = await send();
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.equal(calls.length, 0);
});

test("refusals keep their status and reason, and are not stored either", async () => {
  for (const [status, detail] of [
    [404, "email sign-in is turned off"],
    [404, "Not Found"],
    [409, "This login has been revoked. Restore it first."],
  ]) {
    const res = await route(() => Response.json({ detail }, { status })).send();
    assert.equal(res.status, status);
    assert.equal((await res.json()).error, detail);
    assert.equal(res.headers.get("Cache-Control"), "no-store");
  }
});

test("a code counts down on the server's clock, not the laptop's", () => {
  const server = "Wed, 23 Dec 2026 10:00:00 GMT";
  const fast = Date.parse("2026-12-23T13:00:00Z");
  assert.deepEqual(parseSignInCode(issued, server, fast), {
    code: "0482135796",
    deadline: fast + 15 * 60_000,
  });
  // No usable Date header: the laptop's clock is all there is.
  const now = Date.parse("2026-12-23T10:05:00Z");
  for (const header of [null, "nonsense"])
    assert.equal(parseSignInCode(issued, header, now).deadline, now + 10 * 60_000);
  // A wrong clock never promises more than the 15 minutes a code can last.
  const slow = Date.parse("2026-12-23T01:00:00Z");
  assert.equal(parseSignInCode(issued, null, slow).deadline, slow + 15 * 60_000);
});

test("an answer without a usable code is not shown as one", () => {
  for (const data of [
    null, {}, "0482135796",
    { ...issued, code: 482135796 }, { ...issued, code: "" }, { ...issued, code: "04821 35796" },
    { code: issued.code }, { ...issued, expires_at: "soon" },
  ])
    assert.equal(parseSignInCode(data, null, 0), null);
});

test("each refusal is explained in plain words", () => {
  for (const reason of ["email sign-in is turned off", "Not Found", ""])
    assert.match(signInCodeProblem(404, reason), /not switched on.*Show Credentials/s);
  assert.match(signInCodeProblem(404, "participant not found"), /not find this login/);
  assert.equal(
    signInCodeProblem(409, "This login has been revoked. Restore it first."),
    "This login has been revoked. Restore it first.",
  );
  assert.match(signInCodeProblem(401, "Sign in required."), /signed out/);
  assert.equal(signInCodeProblem(403, "Ask an owner."), "Ask an owner.");
  for (const status of [0, 500, 502, 504])
    assert.match(signInCodeProblem(status, "check the conversation"), /No code came back/);
});

test("time left reads as minutes and seconds", () => {
  assert.equal(timeLeft(15 * 60_000), "15:00");
  assert.equal(timeLeft(61_001), "1:02");
  assert.equal(timeLeft(900), "0:01");
  assert.equal(timeLeft(-5), "0:00");
});

test("signed in counts active logins only, so X never passes Y", () => {
  const row = (last_login_at, revoked = false) => ({ last_login_at, revoked });
  assert.deepEqual(
    signedInCount([row("2026-12-20T10:00:00Z"), row(null), row("2026-12-20T10:00:00Z", true)]),
    { active: 2, signedIn: 1 },
  );
  assert.deepEqual(signedInCount([]), { active: 0, signedIn: 0 });
});

test("a code of any length reads as two groups and loses no digit", () => {
  assert.deepEqual(codeGroups("1234567890"), ["12345", "67890"]);
  assert.deepEqual(codeGroups("12345678"), ["1234", "5678"]);
  for (const code of ["0123456", "123456789012"]) {
    assert.equal(codeGroups(code).join(""), code);
    assert.equal(parseSignInCode({ ...issued, code }, null, 0).code, code);
  }
});
