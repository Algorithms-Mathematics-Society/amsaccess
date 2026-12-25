import test from "node:test";
import assert from "node:assert/strict";
import { api, app, readSource, sessionCookie, setEnv, sources } from "../helpers/app.mjs";

// Being signed in proves nothing: anyone can sign up, and a contest's uid is
// not a secret. A real contest's problems, code, submissions and scoreboard
// are for staff; a practice contest is open to the web room.
const REAL = "11111111-1111-4111-8111-111111111111";
const PRACTICE = "22222222-2222-4222-8222-222222222222";
const PAPER = "the hidden paper";
const CODE = "FX8NPRTT";
const PRIVATE = new RegExp(`${PAPER}|${CODE}`);
const READERS = ["owner", "admin", "problemsetter", "contest_manager", "judge_manager"];
const OUTSIDERS = ["contestant", "firm", "sponsor", "a role added next year", null, undefined, 7];

const contest = (uid, joined = true) => ({
  uid,
  title: "A contest",
  is_practice: uid === PRACTICE,
  joined,
  invite_code: CODE,
  problems: [{ label: "A", title: PAPER, statement_md: PAPER }],
});

/** An API that applies no rule of its own, so that only the website's counts. */
function world({ role, down = {}, contests = [contest(REAL), contest(PRACTICE)] }) {
  setEnv();
  const calls = api((method, path) => {
    const at = `${method} ${path.split("?")[0]}`;
    if (down[at]) return [down[at], { detail: "the API is down" }];
    if (at === "GET /auth/me") return [200, { uid: "u", role }];
    if (at === "GET /contests") return [200, contests];
    if (at === "POST /contests/join") return [200, contests[0]];
    if (at === "GET /submissions") {
      const uid = new URL(path, "http://x").searchParams.get("contest_uid");
      const day = uid === PRACTICE ? 1 : 2;
      return [200, [{ uid: `s-${uid}`, created_at: `2026-12-0${day}T00:00:00Z` }]];
    }
    if (at === "POST /submissions") return [202, { uid: "new" }];
    if (at.startsWith("GET /submissions/")) return [200, { uid: at.split("/")[2], verdict: "AC" }];
    const found = contests.find((c) => path.includes(c.uid));
    if (!found) return [404, { detail: "contest not found" }];
    if (at.endsWith("/scoreboard")) return [200, { rows: [{ display_name: "Somebody" }] }];
    if (at.endsWith("/analytics")) return [200, { roster: 3 }];
    return [200, found];
  });
  const { load } = app({ cookies: { ams_session: sessionCookie("subject") } });
  const call = async (file, method, { uid, query = "", body } = {}) => {
    calls.length = 0;
    const response = await load(`app/api/${file}/route.ts`)[method](
      new Request(`http://x/${query}`, { method, body: body && JSON.stringify(body) }),
      { params: Promise.resolve({ uid }) },
    );
    const text = await response.text();
    return { status: response.status, text, json: JSON.parse(text) };
  };
  return { call, calls, load };
}
const READS = ["contest/[uid]", "org/contests/[uid]"];
const BOARDS = ["contest/[uid]/scoreboard", "org/contests/[uid]/scoreboard"];
const solution = (contest_uid) => ({ contest_uid, problem_label: "A", source: "int main(){}" });

test("without a staff role a real contest is a shell: no problems, no code", async () => {
  for (const role of OUTSIDERS) {
    const { call } = world({ role });
    for (const file of READS) {
      const got = await call(file, "GET", { uid: REAL });
      assert.equal(got.status, 200, `${file} ${role}`);
      assert.doesNotMatch(got.text, PRIVATE, `${file} ${role}`);
      assert.deepEqual([got.json.problems, got.json.invite_code], [[], null]);
      assert.equal(got.json.title, "A contest");
    }
  }
});

test("joining by code gives the same shell, and the list hides the same things", async () => {
  const { call } = world({ role: "contestant" });
  const joined = await call("contest/join", "POST", { body: { code: CODE } });
  assert.deepEqual([joined.status, joined.json.uid, joined.json.joined], [200, REAL, true]);
  assert.doesNotMatch(joined.text, PRIVATE);
  // An intern may not read a real contest either, whichever door is used.
  assert.doesNotMatch((await world({ role: "intern" }).call("contest/join", "POST", { body: { code: CODE } })).text, PRIVATE);

  for (const query of ["", "?archived=1"]) {
    const { json } = await call("org/contests", "GET", { query });
    assert.deepEqual(json.map((c) => [c.uid, c.problems.length, c.invite_code]), [[REAL, 0, null], [PRACTICE, 1, CODE]]);
  }
});

test("without a staff role nothing is submitted to a real contest, and nothing sent on", async () => {
  for (const role of OUTSIDERS) {
    const { call, calls } = world({ role });
    const got = await call("contest/submit", "POST", { body: solution(REAL) });
    assert.equal(got.status, 403);
    assert.equal(
      got.json.error,
      "Not submitted: this contest is taken in the AMS Access app. Open it there and submit from your session.",
    );
    assert.equal(calls.some((c) => c.method === "POST"), false);
  }
});

test("without a staff role there is no scoreboard, no figures and no submissions of a real contest", async () => {
  const { call, calls } = world({ role: "contestant" });
  for (const file of BOARDS) {
    const got = await call(file, "GET", { uid: REAL });
    assert.deepEqual([got.status, got.json.error], [403, "join this contest to see its scoreboard"], file);
    assert.equal(calls.some((c) => c.path.endsWith("/scoreboard")), false);
  }
  const figures = await call("org/contests/[uid]/analytics", "GET", { uid: REAL });
  assert.equal(figures.status, 403);
  assert.match(figures.json.error, /does not have access/);

  assert.equal((await call("contest/submissions", "GET", { query: `?contest_uid=${REAL}` })).status, 403);
  // Without a contest only the practice ones are answered for.
  assert.deepEqual((await call("contest/submissions", "GET")).json.map((s) => s.uid), [`s-${PRACTICE}`]);
  assert.equal((await call("contest/submissions/[uid]", "GET", { uid: `s-${REAL}` })).status, 404);
});

test("a practice contest keeps everything for everybody", async () => {
  for (const role of ["contestant", "intern", "owner"]) {
    const { call } = world({ role, contests: [contest(PRACTICE)] });
    for (const file of READS) assert.deepEqual((await call(file, "GET", { uid: PRACTICE })).json, contest(PRACTICE));
    assert.deepEqual((await call("contest/join", "POST", { body: { code: CODE } })).json, contest(PRACTICE));
    assert.equal((await call("contest/submit", "POST", { body: solution(PRACTICE) })).status, 202);
    for (const file of BOARDS) assert.equal((await call(file, "GET", { uid: PRACTICE })).json.rows.length, 1);
    assert.equal((await call("contest/submissions", "GET", { query: `?contest_uid=${PRACTICE}` })).json.length, 1);
    assert.equal((await call("contest/submissions/[uid]", "GET", { uid: `s-${PRACTICE}` })).json.verdict, "AC");
  }
});

test("staff keep everything", async () => {
  for (const role of READERS) {
    const { call } = world({ role });
    for (const file of READS) assert.deepEqual((await call(file, "GET", { uid: REAL })).json, contest(REAL));
    assert.deepEqual((await call("contest/join", "POST", { body: { code: CODE } })).json, contest(REAL));
    assert.deepEqual((await call("org/contests", "GET")).json, [contest(REAL), contest(PRACTICE)]);
    assert.equal((await call("contest/submit", "POST", { body: solution(REAL) })).status, 202);
    for (const file of BOARDS) assert.equal((await call(file, "GET", { uid: REAL })).json.rows.length, 1);
    assert.equal((await call("org/contests/[uid]/analytics", "GET", { uid: REAL })).json.roster, 3);
    assert.equal((await call("contest/submissions", "GET", { query: `?contest_uid=${REAL}` })).json.length, 1);
    assert.equal((await call("contest/submissions/[uid]", "GET", { uid: "any" })).status, 200);
  }
});

test("a role or a contest that cannot be read closes the door, and says it was an outage", async () => {
  const doors = [
    ...READS.map((file) => [file, "GET", { uid: REAL }]),
    ...BOARDS.map((file) => [file, "GET", { uid: REAL }]),
    ["contest/join", "POST", { body: { code: CODE } }],
    ["contest/submit", "POST", { body: solution(REAL) }],
    ["contest/submissions", "GET", { query: `?contest_uid=${REAL}` }],
    ["contest/submissions", "GET", {}],
    ["contest/submissions/[uid]", "GET", { uid: "s" }],
    ["org/contests", "GET", {}],
    ["org/contests/[uid]/analytics", "GET", { uid: REAL }],
  ];
  for (const [file, method, options] of doors) {
    const { call } = world({ role: "owner", down: { "GET /auth/me": 503 } });
    const got = await call(file, method, options);
    assert.deepEqual([got.status, got.json.error], [503, "the API is down"], file);
  }
  const { call, calls } = world({ role: "contestant", down: { [`GET /contests/${REAL}`]: 503, "GET /contests": 503 } });
  for (const [file, method, options] of doors.slice(2, 4).concat(doors.slice(5, 9))) {
    assert.equal((await call(file, method, options)).status, 503, file);
    assert.equal(calls.some((c) => c.method === "POST" || c.path.endsWith("/scoreboard")), false);
  }
  // A contest that does not say whether it is practice is a real one.
  const vague = { ...contest(REAL), is_practice: undefined };
  assert.doesNotMatch((await world({ role: "contestant", contests: [vague] }).call(READS[0], "GET", { uid: REAL })).text, PRIVATE);
});

test("the answers an API with its own rule gives pass through unchanged", async () => {
  const shell = { ...contest(REAL), problems: [], invite_code: null };
  assert.deepEqual((await world({ role: "contestant", contests: [shell] }).call(READS[0], "GET", { uid: REAL })).json, shell);
  const missing = await world({ role: "contestant", contests: [] }).call(BOARDS[0], "GET", { uid: REAL });
  assert.deepEqual([missing.status, missing.json.error], [404, "contest not found"]);
});

test("no route or page reads a contest from the API past the rule", () => {
  const direct =
    /AmsApi(?:<[^(]*>)?\(\s*(?:"GET",\s*(?:`\/contests\/\$\{encodeURIComponent\(\w+\)\}`|["`]\/contests["`?]|["`]\/submissions(?:["`?]|\/\$\{encodeURIComponent\(\w+\)\}`))|"POST",\s*"\/contests\/join")/;
  assert.match('await callAmsApi<Contest>("GET", `/contests/${encodeURIComponent(uid)}`, null, s)', direct);
  assert.deepEqual(sources("app").filter((file) => direct.test(readSource(file))), []);
});

test("the contest page is built from the same answer", async () => {
  setEnv();
  const { load } = (() => {
    api((_method, path) => (path === "/auth/me" ? [200, { role: "contestant" }] : [200, contest(REAL)]));
    return app({
      cookies: { ams_session: sessionCookie("subject") },
      modules: { "@/components/contest/ContestRoom": { default: () => null } },
    });
  })();
  const page = await load("app/contest/[uid]/page.tsx").default({ params: Promise.resolve({ uid: REAL }) });
  assert.doesNotMatch(JSON.stringify(page.props), PRIVATE);
});
