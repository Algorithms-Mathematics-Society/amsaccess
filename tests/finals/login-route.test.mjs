import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as body from "../../src/lib/server/body.ts";

// The finalist sign-in is reachable by anyone. Whatever the API or the
// network in front of it says on a failure, the page shows it verbatim, so
// the route decides the words and no upstream body passes through.
function route(result) {
  const cookies = [];
  const context = {
    exports: {},
    require(name) {
      if (name === "next/server")
        return {
          NextResponse: {
            json: (data, options = {}) => ({
              data,
              status: 200,
              ...options,
              cookies: { set: (...args) => cookies.push(args) },
            }),
          },
        };
      if (name === "@/lib/server/rateLimit")
        return {
          checkRequestRateLimitAsync: async () => ({ limited: false, remaining: 1, retryAfter: 1 }),
        };
      if (name === "@/lib/server/amsApi")
        return {
          callAmsApi: async () => result,
          // The real one returns strings and `detail` untouched.
          errorMessage: (data) =>
            typeof data === "string" ? data : (data?.detail ?? data?.error ?? "Something went wrong."),
        };
      if (name === "@/lib/server/finalsSession")
        return {
          FINALIST_COOKIE: "ams_finalist",
          finalistCookieOptions: () => ({}),
          mintFinalistValue: () => "minted",
        };
      if (name === "@/lib/server/body") return body;
      throw Error(name);
    },
  };
  vm.runInNewContext(
    ts.transpileModule(
      readFileSync(new URL("../../src/app/api/finals/interviews/login/route.ts", import.meta.url), "utf8"),
      { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
    ).outputText,
    context,
  );
  const submit = () =>
    context.exports.POST(
      new Request("https://test", {
        method: "POST",
        body: JSON.stringify({ login_id: "ams-0412", password: "correct horse" }),
      }),
    );
  return { submit, cookies };
}

test("upstream failure text never reaches the sign-in form", async () => {
  for (const upstream of [
    { status: 503, data: { error: "AMS_INTERNAL_API_SECRET is not configured.", code: "SERVER_ERROR" } },
    { status: 502, data: "<html><body><h1>502 Bad Gateway</h1>nginx/1.24.0</body></html>" },
    { status: 500, data: { detail: "psycopg.OperationalError: connection to 10.0.3.7 refused" } },
    { status: 422, data: { detail: [{ msg: "String should have at most 64 characters" }] } },
    { status: 426, data: { detail: "AMS Access 2.0.0 or newer is required." } },
  ]) {
    const api = route({ ok: false, ...upstream });
    const response = await api.submit();
    assert.ok(response.status >= 400, String(upstream.status));
    assert.doesNotMatch(
      response.data.error,
      /SECRET|html|nginx|psycopg|10\.0\.3\.7|String should|AMS Access 2/,
    );
    assert.match(response.data.error, /^[A-Z].*\.$/);
    assert.deepEqual(api.cookies, []);
  }
});

test("a busy or rate-limited API says to wait, and for how long", async () => {
  for (const status of [503, 429]) {
    const response = await route({
      ok: false,
      status,
      data: { detail: "The exam server is busy. Wait a few seconds and sign in again." },
      retryAfter: "5",
    }).submit();
    assert.equal(response.status, status);
    assert.equal(response.headers?.["Retry-After"], "5");
    assert.match(response.data.error, /wait|shortly/i);
  }
});

test("a wrong credential and a good one keep their answers", async () => {
  const wrong = await route({ ok: false, status: 401, data: { detail: "invalid credentials" } }).submit();
  assert.equal(wrong.status, 401);
  assert.equal(wrong.data.error, "That login id and password did not match.");

  const api = route({ ok: true, status: 200, data: { user: { uid: "u-41", username: "ams-0412", display_name: "A" } } });
  const good = await api.submit();
  assert.equal(good.status, 200);
  assert.equal(api.cookies.length, 1);
});
