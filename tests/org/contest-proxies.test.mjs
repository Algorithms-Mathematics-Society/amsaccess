import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as body from "../../src/lib/server/body.ts";
import * as settings from "../../src/lib/client/contestSettings.ts";
import * as bench from "../../src/lib/benchStandings.ts";
import * as teamSetup from "../../src/lib/teamSetup.ts";

const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
class NextResponse extends Response {
  static json(data, init) {
    return new NextResponse(JSON.stringify(data), init);
  }
}
function load(path, modules, globals = {}) {
  const context = {
    exports: {}, URL, URLSearchParams, Response, ReadableStream, TextEncoder, crypto,
    AbortController, setTimeout, clearTimeout, process: { env: { AMS_INTERNAL_API_SECRET: "x" } },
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
const server = load("lib/server/amsApi.ts", {});
/** The real access rule, for a member of staff. */
const forStaff = load("lib/server/contestAccess.ts", {
  "@/lib/server/amsApi": { callAmsApi: async () => ({ ok: true, status: 200, data: { role: "owner" } }) },
});
function route(path, calls = [], data = { uid: "c" }) {
  return load(path, {
    "@/lib/server/session": { requireSubject: async () => "staff" },
    "@/lib/server/amsApi": { ...server, callAmsApi: async (...args) => (calls.push(args), { ok: true, status: 200, data }) },
    "@/lib/server/body": body,
    "@/lib/server/contestAccess": forStaff,
    "@/lib/client/contestSettings.ts": settings,
    "@/lib/benchStandings.ts": bench,
    "@/lib/teamSetup": { UUID: /./ },
  });
}
const post = (body) => new Request("http://x/", { method: "POST", body: JSON.stringify(body) });
const ctx = { params: Promise.resolve({ uid: "c" }) };
const BASE = "app/api/org/contests/";

test("custom limits reach the API only when set", async () => {
  const calls = [];
  const { POST } = route(`${BASE}[uid]/problems/route.ts`, calls);
  await POST(post({ problem_version_uid: "v", label: "a" }), ctx);
  await POST(post({ problem_version_uid: "v", label: "a", score: 50, custom_time_limit_ms: 3000, custom_memory_limit_mb: 512 }), ctx);
  assert.deepEqual(calls.map((c) => ({ ...c[2] })), [
    { problem_version_uid: "v", label: "A", score: 100 },
    { problem_version_uid: "v", label: "A", score: 50, custom_time_limit_ms: 3000, custom_memory_limit_mb: 512 },
  ]);
});

test("a title without Latin letters or digits is refused in words", async () => {
  const calls = [];
  const { POST } = route(`${BASE}route.ts`, calls);
  const when = { starts_at: "2027-01-01T00:00:00Z", ends_at: "2027-01-01T02:00:00Z" };
  const res = await POST(post({ title: "\u0926\u094c\u0930", ...when }));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, settings.TITLE_NEEDS_LATIN);
  assert.equal(calls.length, 0);
  assert.equal((await POST(post({ title: "Derive 27", ...when }))).status, 201);
});

test("a fractional penalty or freeze is refused in words; whole ones pass unchanged", async () => {
  const calls = [];
  const { PATCH } = route(`${BASE}[uid]/route.ts`, calls);
  for (const body of [{ penalty_minutes: 2.5 }, { freeze_minutes_before_end: 0.5 }]) {
    const res = await PATCH(post(body), ctx);
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /whole number/);
  }
  assert.equal(calls.length, 0);
  await PATCH(post({ freeze_minutes_before_end: 60 }), ctx);
  assert.deepEqual({ ...calls[0][2] }, { freeze_minutes_before_end: 60 });
});

test("lists that grow with the contest are streamed in pieces and arrive whole", async () => {
  const rows = Array.from({ length: 10_000 }, (_, i) => ({ user_uid: `u${i}`, display_name: "\u0928\u093e\u092e ".repeat(12), rank: i }));
  const big = { scoring_mode: "icpc", rows };
  assert.ok(Buffer.byteLength(JSON.stringify(big)) > 1024 * 1024);
  const { GET } = route(`${BASE}[uid]/scoreboard/route.ts`, [], big);
  const res = await GET(new Request("http://x/"), ctx);
  let pieces = 0;
  const parts = [];
  for await (const part of res.body) { pieces += 1; parts.push(part); }
  assert.ok(pieces > 3, `sent in ${pieces}`);
  assert.deepEqual(JSON.parse(Buffer.concat(parts).toString()), big);
  for (const empty of [[], null])
    assert.deepEqual(await server.streamedJson(empty).json(), empty);
});

test("a CSV export passes the upstream body through without buffering it", async () => {
  let sent;
  const { downloadFromAmsApi } = load("lib/server/amsApi.ts", {}, {
    fetch: async () => (sent = new Response("rank,name\n1,A\n", { headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="s.csv"' } })),
  });
  const res = await downloadFromAmsApi("/x", "staff");
  assert.equal(res.body, sent.body);
  assert.equal(res.headers.get("content-disposition"), 'attachment; filename="s.csv"');
  assert.equal(await res.text(), "rank,name\n1,A\n");
});

test("the console table asks for rows without per-test detail; other callers keep it", async () => {
  const row = { uid: "s", score: 40, testcases: [{ testcase_no: 1 }], compile_output: "note" };
  const { GET } = route(`${BASE}[uid]/submissions/route.ts`, [], [row]);
  assert.deepEqual(await (await GET(new Request("http://x/?limit=200&fields=table"), ctx)).json(), [{ ...row, testcases: [], compile_output: "" }]);
  assert.deepEqual(await (await GET(new Request("http://x/?limit=200"), ctx)).json(), [row]);
});

test("the scoreboard passes a page on, and ranks a benchmarking round whole", async () => {
  for (const path of [`${BASE}[uid]/scoreboard/route.ts`, "app/api/contest/[uid]/scoreboard/route.ts"]) {
    const calls = [];
    const page = { scoring_mode: "icpc", rows: [], total: 9000, limit: 30, offset: 60, last_rank: null };
    const { GET } = route(path, calls, page);
    assert.deepEqual(await (await GET(new Request("http://x/?limit=30&offset=60&other=1"), ctx)).json(), page);
    await GET(new Request("http://x/"), ctx);
    assert.deepEqual(calls.map((c) => c[1]), ["/contests/c/scoreboard?limit=30&offset=60", "/contests/c/scoreboard"]);
  }
  const calls = [];
  const { GET } = load(`${BASE}[uid]/scoreboard/route.ts`, {
    "@/lib/server/session": { requireSubject: async () => "staff" },
    "@/lib/benchStandings.ts": bench,
    "@/lib/server/body": body,
    "@/lib/server/contestAccess": forStaff,
    "@/lib/server/amsApi": {
      ...server,
      callAmsApi: async (_method, path) => {
        calls.push(path);
        if (path.endsWith("/benchmarks")) return { ok: true, status: 200, data: [{ user_uid: "b", problem_label: "A", is_baseline: false, status: "ok", speedup: 9, median_ns: 1 }] };
        const rows = ["a", "b"].map((id, i) => ({ rank: i + 1, user_uid: id, username: id, cells: { A: { attempts: 1 } } }));
        return { ok: true, status: 200, data: path.includes("limit") ? { scoring_mode: "bench", rows: rows.slice(0, 1), total: 2 } : { scoring_mode: "bench", rows } };
      },
    },
  });
  const board = await (await GET(new Request("http://x/?limit=1"), ctx)).json();
  assert.deepEqual(board.rows.map((r) => r.user_uid), ["b", "a"]);
  assert.equal("total" in board, false);
  assert.equal(calls.filter((p) => p.endsWith("/scoreboard")).length, 1);
});

test("the session list passes paging on and hands the total back when there is one", async () => {
  const seen = [];
  let headers = { "content-type": "application/json", "X-Total-Count": "7000" };
  const live = load("lib/server/amsApi.ts", {}, {
    fetch: async (url) => (seen.push(new URL(url)), new Response("[]", { headers })),
  });
  const { GET } = load(`${BASE}[uid]/invigilation/route.ts`, {
    "@/lib/server/body": body,
    "@/lib/server/session": { requireSubject: async () => "staff" },
    "@/lib/server/amsApi": live,
  });
  const paged = await GET(new Request("http://x/?view=sessions&limit=5000&offset=5000&q=a%26b&order=joined&other=1"), ctx);
  assert.equal(paged.headers.get("X-Total-Count"), "7000");
  assert.deepEqual(Object.fromEntries(seen[0].searchParams), { limit: "5000", offset: "5000", q: "a&b", order: "joined" });
  headers = { "content-type": "application/json" };
  const old = await GET(new Request("http://x/?view=sessions"), ctx);
  assert.equal(old.headers.has("X-Total-Count"), false);
  assert.equal(seen[1].search, "");
});

test("rejudge progress needs a signed-in user and passes an older API's 404 on", async () => {
  const path = `${BASE}[uid]/rejudges/route.ts`;
  const make = (subject, answer, calls = []) => load(path, {
    "@/lib/server/session": { requireSubject: async () => subject },
    "@/lib/server/amsApi": { ...server, callAmsApi: async (...args) => (calls.push(args), answer) },
  }).GET(new Request("http://x/"), ctx);
  const none = [];
  assert.equal((await make(null, null, none)).status, 401);
  assert.equal(none.length, 0);
  const calls = [];
  const rows = [{ uid: "r", finished: false }];
  assert.deepEqual(await (await make("staff", { ok: true, status: 200, data: rows }, calls)).json(), rows);
  assert.deepEqual(calls[0].slice(0, 2), ["GET", "/contests/c/rejudges"]);
  assert.equal(calls[0][3], "staff");
  assert.equal((await make("staff", { ok: false, status: 404, data: { detail: "Not Found" } })).status, 404);
});

test("sign-in codes are offered only when the API says they are on", async () => {
  const answers = [
    [{ ok: true, status: 200, data: { minimum: "", email_sign_in: true } }, true],
    [{ ok: true, status: 200, data: { minimum: "", email_sign_in: false } }, false],
    // The API before codes existed, and one that cannot be reached.
    [{ ok: true, status: 200, data: { minimum: "", latest: "", download_url: "" } }, false],
    [{ ok: false, status: 503, data: { error: "down" } }, false],
  ];
  for (const [answer, available] of answers) {
    const { GET } = load("app/api/org/sign-in-codes/route.ts", {
      "@/lib/server/session": { requireSubject: async () => "staff" },
      "@/lib/server/amsApi": { ...server, callAmsApi: async () => answer },
    });
    assert.deepEqual(await (await GET()).json(), { available });
  }
});

test("deleting a team answers without a body, as the API does", async () => {
  const uid = "11111111-1111-4111-8111-111111111111";
  const calls = [];
  const { DELETE } = load(`${BASE}[uid]/team-round/[[...action]]/route.ts`, {
    "@/lib/server/teamAccess": { teamAccess: async () => "staff" },
    "@/lib/server/amsApi": { ...server, callAmsApi: async (...args) => (calls.push(args), { ok: true, status: 204, data: null }) },
    "@/lib/server/body": body,
    "@/lib/server/boundedUpload": {},
    "@/lib/teamSetup": teamSetup,
  });
  const res = await DELETE(new Request("http://x/", { method: "DELETE" }), {
    params: Promise.resolve({ uid, action: ["teams", uid] }),
  });
  assert.equal(res.status, 204);
  assert.equal(await res.text(), "");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(calls.length, 1);
});

test("adding from the directory passes on the wish for printed credentials", async () => {
  const calls = [];
  const { POST } = route(`${BASE}[uid]/participants/from-directory/route.ts`, calls, { added: [] });
  const wishes = [{ issue_passphrases: true }, { issue_passphrases: false }, {}, { issue_passphrases: "yes" }];
  for (const wish of wishes) await POST(post({ student_uids: ["s"], ...wish }), ctx);
  assert.deepEqual(calls.map((call) => call[2].issue_passphrases), [true, false, false, false]);
});
