// Every route under src/app/api, found from the files, so a new one is covered
// the day it is written. A route is closed unless scripts/open-routes.mjs names
// it. scripts/check-built-auth.cjs asks the same of the finished build.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match.js";
import { NextRequest } from "next/server.js";
import { ASK, METHODS, OPEN, REFUSAL } from "../../scripts/open-routes.mjs";
import { api, app, sessionCookie, setEnv, sources } from "../helpers/app.mjs";

const UID = "11111111-1111-4111-8111-111111111111";
const PARAMS = {
  kind: "entry",
  sha256: "a".repeat(64),
};
const files = sources("app/api").filter((file) => file.endsWith("/route.ts"));
const name = (file) => file.slice("app/api/".length, -"/route.ts".length);

/** Values for the names in a route's folders; `[[...x]]` may stay empty. */
function params(file, rest) {
  const values = {};
  for (const [, optional, dots, key] of file.matchAll(
    /\[(\[)?(\.\.\.)?(\w+)\]/g,
  )) {
    if (!dots) values[key] = PARAMS[key] ?? UID;
    else if (rest || !optional) values[key] = rest ?? [UID];
  }
  return Promise.resolve(values);
}
function request(file, method, { query = "view=sessions", body = "{}" } = {}) {
  const path = name(file).replace(/\/?\[\[.*$/, "").replace(/\[.*?\]/g, UID);
  return new NextRequest(`https://site.invalid/api/${path}?${query}`, {
    method,
    headers: { "x-real-ip": "203.0.113.7" },
    ...(method === "GET" || method === "HEAD" ? {} : { body }),
  });
}
const DESK = {
  FINALS_DESK_USER: "desk",
  FINALS_DESK_PASSWORD: "desk-password",
  FINALS_DESK_SUBJECT: "desk-subject",
  FINALS_DESK_SESSION_SECRET: "desk-secret",
  AMSADMIN_USER: "admin",
  AMSADMIN_PASSWORD: "admin-password",
  AMSADMIN_SESSION_SECRET: "admin-secret",
  // For local work only: it must not open a production build.
  AMS_DEV_SUBJECT: "developer",
};
/** Loads a route with these cookies. */
function route(file, cookies) {
  setEnv(DESK);
  delete globalThis.__amsRateLimitStore;
  const { load, jar } = app({ cookies });
  return { handlers: load(file), jar };
}
const handlers = files.flatMap((file) => {
  const exported = route(file, {}).handlers;
  return METHODS.filter((method) => exported[method]).map((method) => ({
    file,
    method,
    id: `${method} ${name(file)}`,
  }));
});

const past = Math.floor(Date.now() / 1000) - 60;
/** A console's cookie value; `purpose` is signed but not sent. */
const signed = (purpose, payload, secret) =>
  `${payload}.${createHmac("sha256", secret).update(purpose + payload).digest("base64url")}`;
const person = (user, exp) =>
  Buffer.from(JSON.stringify({ user, exp })).toString("base64url");
const COOKIES = {
  "no cookie": {},
  "a cookie that ran out": {
    ams_session: sessionCookie("staff", { expires: past }),
    ams_finals_desk: signed("finals-desk.v1.", person("desk", past * 1000), "desk-secret"),
    ams_admin_session: signed("ams-admin.v1.", person("admin", past * 1000), "admin-secret"),
  },
  "a cookie signed with another key": {
    ams_session: sessionCookie("staff", { secret: "guessed" }),
    ams_finals_desk: signed("finals-desk.v1.", person("desk", Date.now() + 1e6), "guessed"),
    ams_admin_session: signed("ams-admin.v1.", person("admin", Date.now() + 1e6), "guessed"),
  },
  "a cookie whose name was changed": {
    ams_session: sessionCookie("staff").replace("staff", "owner"),
  },
  "a cookie without a signature": {
    ams_session: `staff.${past + 7_200}`,
    ams_finals_desk: person("desk", Date.now() + 1e6),
    ams_admin_session: person("admin", Date.now() + 1e6),
  },
};

test("the list of open routes names only routes that exist", () => {
  const ids = handlers.map((handler) => handler.id);
  assert(ids.length > 90, `only ${ids.length} handlers found`);
  for (const id of Object.keys(OPEN)) assert(ids.includes(id), id);
});

/** One call of a handler, with what reached the API. */
async function ask({ file, method, id }, cookies, asked = {}, rest) {
  const calls = api(() => [200, { role: "owner", status: "active", passes: [] }]);
  const { handlers: exported } = route(file, cookies);
  const response = await exported[method](request(file, method, asked), {
    params: params(file, rest),
  });
  return { id, response, calls };
}
const rests = (file) => (file.includes("[...") ? [undefined, [UID]] : [undefined]);

for (const [what, cookies] of Object.entries(COOKIES))
  test(`with ${what}, no route answers or asks the API`, async () => {
    const wrong = [];
    for (const handler of handlers) {
      if (OPEN[handler.id]) continue;
      for (const asked of ASK[handler.id] ?? [{}])
        for (const rest of rests(handler.file)) {
          const { id, response, calls } = await ask(handler, cookies, asked, rest);
          if (response.status !== (REFUSAL[id] ?? 401) || calls.length > 0)
            wrong.push(`${id} ${asked.query ?? ""}: ${response.status}, ${calls.length} calls`);
        }
    }
    assert.deepEqual(wrong, []);
  });

const SIGNED_IN = {
  ams_session: sessionCookie("staff"),
  ams_finals_desk: signed("finals-desk.v1.", person("desk", Date.now() + 1e6), "desk-secret"),
  ams_admin_session: signed("ams-admin.v1.", person("admin", Date.now() + 1e6), "admin-secret"),
};

test("with a sign-in, every route lets the visitor past and names him to the API", async () => {
  const wrong = [];
  for (const handler of handlers) {
    if (OPEN[handler.id]) continue;
    for (const asked of ASK[handler.id] ?? [{}])
      for (const rest of rests(handler.file)) {
        const { id, response, calls } = await ask(handler, SIGNED_IN, asked, rest);
        if (response.status === 401) wrong.push(`${id}: 401`);
        for (const call of calls)
          if (!["staff", "desk-subject"].includes(call.subject))
            wrong.push(`${id}: asked as ${call.subject}`);
      }
  }
  assert.deepEqual(wrong, []);
});

const ODD = Object.fromEntries(
  // Every field a route reads, holding something that is neither text nor list.
  [
    "action", "category", "check_kind", "code", "device_fingerprint",
    "display_name", "email", "emails", "ends_at", "key", "label", "languages",
    "lane", "login_id", "message", "name", "password", "problem_label",
    "problem_version_uid", "role", "slotId", "slug", "source",
    "source_contest_uid", "starts_at", "student_uids", "template_name", "text",
    "title", "uids", "url", "user",
  ].map((field) => [field, { a: 1 }]),
);
test("no body makes a route fall over", async () => {
  const wrong = [];
  const sent = ["null", "[]", "7", '"text"', "true", "{", "", JSON.stringify(ODD)];
  for (const handler of handlers) {
    if (handler.method === "GET" || handler.method === "HEAD") continue;
    for (const asked of ASK[handler.id] ?? [{}])
      for (const body of sent) {
        const said = `${handler.id} ${asked.query ?? ""} ${body.slice(0, 12)}`;
        try {
          const { response } = await ask(handler, SIGNED_IN, { ...asked, body });
          if (response.status === 500) wrong.push(`${said}: 500`);
        } catch (error) {
          wrong.push(`${said}: ${error}`);
        }
      }
  }
  assert.deepEqual(wrong, []);
});

/** The Cache-Control a browser gets: the site's rule wins over the route's. */
async function cacheRules() {
  const { default: config } = await import("../../next.config.mjs");
  const rules = (await config.headers())
    .map(({ source, has, headers }) => ({
      match: has ? () => false : getPathMatch(source, { strict: true }),
      value: headers.find(({ key }) => key === "Cache-Control")?.value,
    }))
    .filter((rule) => rule.value);
  return (path) => rules.findLast((rule) => rule.match(path))?.value;
}

test("no answer about a person or a contest is kept, only statement images are", async () => {
  const rule = await cacheRules();
  const image = "org/problems/[uid]/versions/[versionUid]/assets/[sha256]";
  const shown = ["contact", "count", "health", "releases/download", "releases/latest", "waitlist"];
  const wrong = files
    .map(name)
    .filter((route) => !shown.includes(route) && route !== image)
    .flatMap((route) => [
      route.replace(/\/?\[\[.*$/, "").replace(/\[.*?\]/g, UID),
      route.replace(/\[\[?.*?\]\]?/g, UID),
    ])
    .filter((path) => rule(`/api/${path}`) !== "private, no-store");
  assert.deepEqual(wrong, []);
  for (const route of [...shown, image])
    assert.equal(rule(`/api/${route.replace(/\[.*?\]/g, UID)}`), undefined, route);
});

test("only a JSON object counts as a body", async () => {
  setEnv();
  const { readJsonObject, text, list } = app().load("lib/server/body.ts");
  const read = (body) =>
    readJsonObject(new Request("https://site.invalid/", { method: "POST", body }));
  for (const body of ["null", "[]", '[{"a":1}]', "7", '"text"', "true", "{", ""])
    assert.equal(await read(body), null, body);
  assert.deepEqual(await read('{"a":1}'), { a: 1 });
  assert.deepEqual([text("a"), text(1), text(null), text({}), text(undefined)], ["a", "", "", "", ""]);
  assert.deepEqual([list(["a", "", 1, "b"]), list("ab"), list(null)], [["a", "b"], [], []]);
});
