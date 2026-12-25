import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { ACTIONS, isCounted, pageName } from "../../src/lib/visit-names.ts";
import { useCases } from "../../src/lib/use-cases.ts";
import { app, readSource, setEnv, sources } from "../helpers/app.mjs";

const STORE = { UPSTASH_REDIS_URL: "https://store.invalid", UPSTASH_REDIS_TOKEN: "fixture" };

/** A made-up store that answers a pipeline; `sent` keeps the commands. */
function store(answer = (commands) => commands.map(() => ({ result: 1 }))) {
  const sent = [];
  globalThis.fetch = async (_url, init) => {
    const commands = JSON.parse(init.body);
    sent.push(...commands);
    return Response.json(answer(commands));
  };
  return sent;
}
const post = (body, headers = {}) =>
  app().load("app/api/count/route.ts").POST(
    new Request("https://site.invalid/api/count", { method: "POST", body: JSON.stringify(body), headers }),
  );

test("a page is counted under its own name, and every guide as one", () => {
  assert.equal(pageName("/"), "/");
  assert.equal(pageName("/", "app.amsaccess.com"), "/download");
  assert.equal(pageName("/pricing/"), "/pricing");
  assert.equal(pageName("/docs/candidate-setup"), "/docs");
  assert.equal(pageName("/org/contests/abc"), null);
  assert.equal(pageName("/made-up"), null);
  for (const { slug } of useCases) assert.ok(pageName(`/use-cases/${slug}`), slug);
  const pages = readdirSync(new URL("../../src/app/(marketing)", import.meta.url), { withFileTypes: true });
  for (const { name } of pages.filter((entry) => entry.isDirectory() && entry.name !== "use-cases"))
    assert.ok(pageName(`/${name}`), name);
});

test("every button that is counted uses a known name", () => {
  const used = sources(".").flatMap((file) =>
    [...readSource(file).matchAll(/data-count="([^"]+)"/g)].map(([, name]) => name),
  );
  assert.deepEqual([...new Set(used)].sort(), ["download", "plan", "quote"]);
  for (const name of used) assert.ok(name in ACTIONS, name);
  assert.equal(isCounted("toString"), false);
});

test("a count adds one to today's total and keeps nothing about the visitor", async () => {
  setEnv(STORE);
  const sent = store();
  const answer = await post({ name: "plan" }, { "x-real-ip": "192.0.2.7", "user-agent": "Fixture Browser" });
  assert.deepEqual(await answer.json(), { ok: true, data: { counted: true } });
  assert.match(sent[0][1], /^site_counts:\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual([sent[0][0], ...sent[0].slice(2)], ["hincrby", "plan", 1]);
  assert.equal(sent[1][0], "expire");
  assert.equal(sent.length, 2);
  assert.doesNotMatch(JSON.stringify(sent), /192\.0\.2\.7|Fixture/);
});

test("the day changes at midnight in India", () => {
  const { lastDays } = app().load("lib/server/visitCounts.ts");
  assert.deepEqual(lastDays(2, Date.parse("2026-12-31T18:29:00Z")), ["2026-12-31", "2026-12-30"]);
  assert.deepEqual(lastDays(2, Date.parse("2026-12-31T18:31:00Z")), ["2027-01-01", "2026-12-31"]);
});

test("unknown names, robots and previews count nothing", async () => {
  setEnv(STORE);
  const sent = store();
  for (const body of [{ name: "/org" }, { name: 5 }, null, {}]) assert.equal((await post(body)).status, 400);
  assert.deepEqual((await (await post({ name: "/" }, { "user-agent": "Examplebot/1.0" })).json()).data, { counted: false });
  setEnv({ ...STORE, VERCEL_ENV: "preview" });
  assert.deepEqual((await (await post({ name: "/" })).json()).data, { counted: false });
  setEnv();
  assert.deepEqual((await (await post({ name: "/" })).json()).data, { counted: false });
  assert.equal(sent.length, 0);
});

test("a store that fails says so and does not break the page", async () => {
  setEnv(STORE);
  globalThis.fetch = async () => { throw new Error("offline"); };
  assert.equal((await post({ name: "/" })).status, 503);
});

test("the numbers are read for owners and admins only", async () => {
  const text = readSource("app/(org)/org/(console)/visits/page.tsx");
  assert.ok(text.indexOf("await mayRead()") < text.indexOf("await readCounts("));
  setEnv(STORE);
  // The store sends its texts as base64.
  const sent = ["plan", "3", "/", "9"].map((text) => Buffer.from(text).toString("base64"));
  store((commands) => commands.map((_, index) => ({ result: index ? [] : sent })));
  const days = await app().load("lib/server/visitCounts.ts").readCounts(2);
  assert.deepEqual(days.map(({ counts }) => counts), [{ plan: 3, "/": 9 }, {}]);
});

test("the contact form keeps its message to the size the server takes", () => {
  const form = readFileSync(new URL("../../src/app/(marketing)/contact/ContactForm.tsx", import.meta.url), "utf8");
  const longest = "Planning: Not sure yet\n\n".length;
  assert.ok(Number(form.match(/maxLength=\{(3\d{3})\}/)[1]) + longest <= 4000);
});
