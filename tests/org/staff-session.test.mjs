// The staff cookie, and who may open the area for firms.
import assert from "node:assert/strict";
import test from "node:test";
import { api, app, sessionCookie, setEnv } from "../helpers/app.mjs";

const HOUR = 3_600_000;

test("a session is accepted for its twelve hours and not after", async (t) => {
  setEnv();
  const { load } = app();
  const { mintSessionValue, readSessionValue } = load("lib/server/session.ts");
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const value = mintSessionValue("staff");
  assert.equal(readSessionValue(value), "staff");
  t.mock.timers.setTime(now + 12 * HOUR - 2_000);
  assert.equal(readSessionValue(value), "staff");
  t.mock.timers.setTime(now + 12 * HOUR + 2_000);
  assert.equal(readSessionValue(value), null);
});

test("the cookie is out of reach for scripts and other sites", () => {
  setEnv();
  const { sessionCookieOptions } = app().load("lib/server/session.ts");
  assert.deepEqual(sessionCookieOptions(), {
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    path: "/",
    maxAge: 12 * 60 * 60,
  });
});

/** What the firms area answers somebody with this role and status. */
async function firms(me) {
  setEnv();
  const calls = api((_method, path) => [200, path === "/auth/me" ? me : { items: [] }]);
  const { load } = app({ cookies: { ams_session: sessionCookie("person") } });
  const { GET } = load("app/api/firms/talent/route.ts");
  const { NextRequest } = await import("next/server.js");
  const response = await GET(new NextRequest("https://site.invalid/api/firms/talent"), {
    params: Promise.resolve({}),
  });
  return { status: response.status, asked: calls.filter((call) => call.path !== "/auth/me").length };
}

test("the firms area opens for its roles only, and for active accounts only", async () => {
  for (const role of ["owner", "admin", "problemsetter", "firm", "sponsor", "employer"]) {
    assert.deepEqual(await firms({ role, status: "active" }), { status: 200, asked: 1 }, role);
    for (const status of ["disabled", "blocked", "", undefined])
      assert.deepEqual(await firms({ role, status }), { status: 403, asked: 0 }, `${role} ${status}`);
  }
  for (const role of ["contestant", "intern", "contest_manager", "judge_manager", "", null, undefined])
    assert.deepEqual(await firms({ role, status: "active" }), { status: 403, asked: 0 }, String(role));
});
