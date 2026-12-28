// A request that a page of another site made: no sign-in cookie counts for it
// and its body is not read. The browser keeps the cookies back already
// (SameSite); this is the site's own check.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { api, app, readSource, sessionCookie, setEnv, sources } from "../helpers/app.mjs";

const HOST = "www.example.test";
const OWN = [
  ["a page of this site", { origin: `https://${HOST}` }],
  ["a page of this site, in a new browser", { origin: `https://${HOST}`, "sec-fetch-site": "same-origin" }],
  // The hosting platform may answer under a name of its own.
  ["the browser vouches for it", { origin: "https://other.test", "sec-fetch-site": "same-origin" }],
  ["the platform passes the name on", { origin: "https://org.example.test", "x-forwarded-host": "org.example.test" }],
  ["capital letters in the name", { origin: "https://www.example.test", host: "WWW.Example.Test" }],
  ["a link in an e-mail", { "sec-fetch-site": "cross-site" }],
  ["an address somebody typed", { "sec-fetch-site": "none" }],
  ["no word about it", {}],
];
const OTHER = [
  ["another site", { origin: "https://evil.test" }],
  ["another site, in a new browser", { origin: "https://evil.test", "sec-fetch-site": "cross-site" }],
  ["a neighbour under the same name", { origin: "https://old.example.test", "sec-fetch-site": "same-site" }],
  ["our name as the start of theirs", { origin: `https://${HOST}.evil.test` }],
  ["our name on another port", { origin: `https://${HOST}:8443` }],
  ["a page that hides where it is from", { origin: "null" }],
  ["something that is no address", { origin: "evil" }],
];
const request = (headers, body = { a: 1 }) =>
  new Request(`https://${HOST}/api/x`, {
    method: "POST",
    headers: { host: HOST, ...headers },
    body: JSON.stringify(body),
  });

beforeEach(() => setEnv());

for (const [groups, from] of [[OWN, true], [OTHER, false]])
  for (const [name, headers] of groups)
    test(`${from ? "counts" : "does not count"}: ${name}`, async () => {
      const given = { host: HOST, ...headers };
      const { load } = app({ cookies: { ams_session: sessionCookie("someone") }, headers: given });
      assert.equal(await load("lib/server/session.ts").requireSubject(), from ? "someone" : null);
      assert.deepEqual(await load("lib/server/body.ts").readJsonObject(request(headers)), from ? { a: 1 } : null);
    });

test("the consoles and the finalist ask the same question", async () => {
  setEnv({
    AMSADMIN_USER: "one", AMSADMIN_PASSWORD: "fixture-one", AMSADMIN_SESSION_SECRET: "fixture-a",
    FINALS_DESK_USER: "two", FINALS_DESK_PASSWORD: "fixture-two", FINALS_DESK_SESSION_SECRET: "fixture-b",
  });
  const jar = {};
  const first = app({ cookies: jar, headers: { host: HOST } });
  await first.load("lib/server/amsAdmin.ts").setAmsAdminSession();
  await first.load("lib/server/finalsDesk.ts").setFinalsDeskSession();
  const finalist = first.load("lib/server/finalsSession.ts");
  const cookies = {
    ...Object.fromEntries(first.jar),
    [finalist.FINALIST_COOKIE]: finalist.mintFinalistValue({ uid: "u", loginId: "l", displayName: "n" }),
  };
  for (const [origin, answer] of [[`https://${HOST}`, true], ["https://evil.test", false]]) {
    const { load } = app({ cookies, headers: { host: HOST, origin } });
    assert.equal(await load("lib/server/amsAdmin.ts").isAmsAdminAuthenticated(), answer, "admin");
    assert.equal(await load("lib/server/finalsDesk.ts").isFinalsDeskAuthenticated(), answer, "desk");
    assert.equal((await load("lib/server/finalsSession.ts").getFinalist()) !== null, answer, "finalist");
  }
});

test("a change asked for by another site never reaches the server", async () => {
  const calls = api(() => [200, {}]);
  const { load } = app({
    cookies: { ams_session: sessionCookie("someone") },
    headers: { host: HOST, origin: "https://evil.test" },
  });
  const { POST } = load("app/api/contest/join/route.ts");
  const answer = await POST(request({ origin: "https://evil.test", "content-type": "text/plain" }, { code: "ABC" }));
  assert.ok(answer.status >= 400 && answer.status < 500, String(answer.status));
  assert.deepEqual(calls, []);
});

test("only this site signs a person out", async () => {
  const { POST } = app().load("app/api/auth/logout/route.ts");
  const own = await POST(request({ origin: `https://${HOST}` }));
  assert.equal(own.status, 200);
  assert.match(own.headers.get("set-cookie"), /^ams_session=;.*Max-Age=0/);
  const other = await POST(request({ origin: "https://evil.test" }));
  assert.equal(other.status, 403);
  assert.equal(other.headers.get("set-cookie"), null);
});

test("no file reads a cookie or a JSON body past the shared readers", () => {
  const past = (pattern, own) =>
    sources("").filter((file) => file !== own && file !== "middleware.ts" && pattern.test(readSource(file)));
  assert.deepEqual(past(/\.get\((?:SESSION_COOKIE|FINALIST_COOKIE|COOKIE_NAME)\)|cookies\(\)\)\.get/, "lib/server/ownCookie.ts"), []);
  assert.deepEqual(past(/\b(?:request|req)\.json\(\)/, "lib/server/body.ts"), []);
});
