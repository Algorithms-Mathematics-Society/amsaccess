import test from "node:test";
import assert from "node:assert/strict";
import {
  countWaitingOnStaff,
  failedDetail,
  groupAppReports,
  helpMayBeMissing,
  loadContestTickets,
  mergeIssues,
  programCalls,
  readAppReports,
} from "../../src/lib/client/issuesInbox.ts";

const t = (minutes) =>
  new Date(Date.parse("2026-11-16T10:00:00Z") + minutes * 60_000).toISOString();
const now = Date.parse(t(60));
const resume = (uid, status, at) => ({
  uid,
  status,
  reason: "",
  device_fingerprint: "d",
  created_at: at,
  session_uid: "s",
  display_name: uid,
  login_id: uid,
  resume_count: 0,
});
const incident = (uid, status, at) => ({
  uid,
  status,
  category: "technical",
  message: "help",
  contact: "",
  created_at: at,
  display_name: uid,
  login_id: uid,
});
const report = (uid, device, passed, failed, at) => ({
  uid,
  device_fingerprint: device,
  os_name: "macos",
  app_version: "1",
  passed,
  failed_checks: failed,
  display_name: uid,
  created_at: at,
});
const ticket = (uid, contest_uid, status, at) => ({
  uid,
  contest_uid,
  email: "e@example.test",
  phone: "",
  name: uid,
  category: "LOGIN_ISSUE",
  status,
  updated_at: at,
});

test("open items come first by urgency then longest waiting; resolved newest first", () => {
  const raw = {
    resumes: [
      resume("r-new", "pending", t(20)),
      resume("r-old", "pending", t(5)),
      resume("r-done", "approved", t(1)),
    ],
    incidents: [
      incident("i-open", "open", t(0)),
      incident("i-done", "resolved", t(30)),
    ],
    sessions: [],
  };
  const items = mergeIssues({
    raw,
    now,
    readiness: [report("gate", "dev1", false, ["camera"], t(2))],
    overrides: [],
    tickets: [
      ticket("tk", "c", "open", t(-10)),
      ticket("tk-done", "c", "resolved", t(40)),
    ],
  });
  assert.deepEqual(
    items.map((i) => i.id),
    [
      "resume:r-old",
      "resume:r-new",
      "incident:i-open",
      "entry:gate",
      "ticket:tk",
      "ticket:tk-done",
      "incident:i-done",
      "resume:r-done",
    ],
  );
  assert.deepEqual(
    items.map((i) => i.open),
    [true, true, true, true, true, false, false, false],
  );
});

test("open re-entry and help counts match the status strip count", () => {
  const raw = {
    resumes: [
      resume("a", "pending", t(0)),
      resume("b", "rejected", t(0)),
      resume("c", "pending", t(1)),
    ],
    incidents: [
      incident("x", "open", t(0)),
      incident("y", "in_progress", t(0)),
      incident("z", "resolved", t(0)),
    ],
    sessions: [],
  };
  const open = mergeIssues({
    raw,
    readiness: [],
    overrides: [],
    tickets: [],
    now,
  }).filter((i) => i.open);
  const strip = countWaitingOnStaff(raw);
  assert.equal(open.filter((i) => i.kind === "resume").length, strip.waiting);
  assert.equal(
    open.filter((i) => i.kind === "incident").length,
    strip.openHelp,
  );
  assert.deepEqual(strip, { waiting: 2, openHelp: 2, programs: 0 });
});

test("entry-gate block uses the latest report per device and is resolved once every failed check is waived", () => {
  const raw = { resumes: [], incidents: [], sessions: [] };
  const readiness = [
    report("old", "dev", false, ["camera", "vm"], t(0)),
    report("new", "dev", false, ["camera", "vm"], t(5)),
    report("fixed", "dev2", false, ["vm"], t(0)),
    report("fixed2", "dev2", true, [], t(6)),
  ];
  const grant = (check, extra = {}) => ({
    uid: check,
    device_fingerprint: "dev",
    check_kind: check,
    reason: "ok",
    expires_at: t(120),
    revoked: false,
    granted_by: "staff",
    ...extra,
  });
  const run = (overrides) =>
    mergeIssues({ raw, readiness, overrides, tickets: [], now });
  assert.deepEqual(
    run([]).map((i) => [i.id, i.open, i.detail]),
    [["entry:new", true, "Failed: camera, vm"]],
  );
  assert.deepEqual(
    run([grant("camera")]).map((i) => [i.open, i.detail]),
    [[true, "Failed: vm"]],
  );
  assert.deepEqual(
    run([grant("camera"), grant("vm")]).map((i) => [i.open, i.status]),
    [[false, "waived"]],
  );
  assert.equal(
    run([grant("camera"), grant("vm", { revoked: true })])[0].open,
    true,
    "revoked waiver does not count",
  );
  assert.equal(
    run([grant("camera"), grant("vm", { expires_at: t(30) })])[0].open,
    true,
    "expired waiver does not count",
  );
});

test("contest tickets use the scoped API and traverse more than 20 pages", async (context) => {
  const contestUid = "d364cd25-61df-402a-949a-d169afcc1741";
  const calls = [];
  context.mock.method(globalThis, "fetch", async (url) => {
    const { searchParams } = new URL(url, "https://example.test");
    const offset = Number(searchParams.get("cursor") || 0);
    calls.push(Object.fromEntries(searchParams));
    const uid = `11111111-1111-4111-8111-${String(offset).padStart(12, "0")}`;
    return Response.json({
      items: [ticket(uid, contestUid, "resolved", t(0))],
      has_more: offset < 21,
      next_cursor: offset < 21 ? String(offset + 1) : null,
    });
  });

  const tickets = await loadContestTickets(contestUid, "resolved");
  assert.deepEqual(
    calls,
    Array.from({ length: 22 }, (_, offset) => ({
      status: "resolved",
      pagination: "cursor",
      ...(offset ? { cursor: String(offset) } : {}),
      contest_uid: contestUid,
    })),
  );
  assert.equal(tickets.length, 22);
});

test("a contest ticket read fails when a page cannot advance", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [], has_more: true }),
  );
  await assert.rejects(loadContestTickets("c", "open"), /incomplete/);
  assert.equal(fetch.mock.callCount(), 1);
});

test("a contest ticket read fails when the server ignores the contest filter", async (context) => {
  context.mock.method(globalThis, "fetch", async () =>
    Response.json({
      items: [
        ticket(
          "11111111-1111-4111-8111-111111111111",
          "elsewhere",
          "open",
          t(0),
        ),
      ],
      has_more: false,
    }),
  );
  await assert.rejects(loadContestTickets("c", "open"), /incomplete/);
});

test("cursor traversal keeps all tickets when replies change updated timestamps", async (context) => {
  const contest = "d364cd25-61df-402a-949a-d169afcc1741";
  const ids = [1, 2, 3].map(
    (n) => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`,
  );
  const calls = [];
  context.mock.method(globalThis, "fetch", async (url) => {
    const query = new URL(url, "https://example.test").searchParams;
    calls.push(Object.fromEntries(query));
    const index = query.has("cursor") ? Number(query.get("cursor")) : 0;
    return Response.json({
      items: [ticket(ids[index], contest, "open", t(99 - index))],
      has_more: index < 2,
      next_cursor: index < 2 ? String(index + 1) : null,
    });
  });
  const items = await loadContestTickets(contest, "open");
  assert.deepEqual(
    items.map((item) => item.uid),
    ids,
  );
  assert(
    calls.every(
      (query) => query.pagination === "cursor" && !("offset" in query),
    ),
  );
});

test("fresh cursor tokens cannot hide duplicate ticket pages", async (context) => {
  let page = 0;
  context.mock.method(globalThis, "fetch", async () =>
    Response.json({
      items: [
        ticket("11111111-1111-4111-8111-111111111111", "c", "open", t(page++)),
      ],
      has_more: true,
      next_cursor: String(page),
    }),
  );
  await assert.rejects(loadContestTickets("c", "open"), /incomplete/);
  assert.equal(page, 2);
});

const app = (uid, category, who, at, message = "", status = "open") => ({
  ...incident(uid, status, at),
  category,
  message,
  display_name: who,
  login_id: who,
});
const sitting = (login_id, status = "active") => ({ uid: login_id, login_id, status });

test("one real request stands above 199 reports of the app, and is counted alone", () => {
  const raw = {
    resumes: [],
    incidents: [
      ...Array.from({ length: 199 }, (_, k) =>
        app(`m${k}`, "media_toggle_off", `p${k % 5}`, t(10 + k), "Microphone turned off by contestant"),
      ),
      incident("asks", "open", t(0)),
    ],
    sessions: [],
  };
  const items = mergeIssues({ raw, readiness: [], overrides: [], tickets: [], now });
  assert.deepEqual(items.map((i) => i.id), ["incident:asks"]);
  assert.deepEqual(countWaitingOnStaff(raw), { waiting: 0, openHelp: 1, programs: 0 });
  const groups = groupAppReports(readAppReports(raw).others);
  assert.equal(groups.length, 5);
  assert.equal(groups.reduce((sum, g) => sum + g.count, 0), 199);
  assert.equal(groups[0].text, "Microphone turned off by contestant");
  // The list is full of the app's own reports: somebody older can be missing.
  assert.equal(helpMayBeMissing(raw), true);
  // A server that marks its rows sends every open request.
  const marked = raw.incidents.map((i) => ({ ...i, from_app: false }));
  assert.equal(helpMayBeMissing({ ...raw, incidents: marked }), false);
  assert.equal(helpMayBeMissing({ ...raw, incidents: raw.incidents.slice(1) }), false);
});

test("a program is still open only while its newest report says so and the person sits", () => {
  const raw = {
    resumes: [],
    incidents: [
      app("a1", "blocked_app_started", "open", t(5), "TeamViewer.exe, TeamViewer.exe"),
      app("b2", "blocked_app_resolved", "closed", t(6), "ms-teams.exe"),
      app("b1", "blocked_app_started", "closed", t(5), "ms-teams.exe"),
      app("c1", "blocked_app_started", "left", t(5), "ms-teams.exe"),
      app("d1", "blocked_app_started", "handled", t(5), "ms-teams.exe", "resolved"),
      incident("late", "open", t(50)),
    ],
    sessions: [sitting("open"), sitting("closed"), sitting("left", "submitted"), sitting("handled")],
  };
  const items = mergeIssues({
    raw,
    readiness: [report("gate", "dev", false, ["restricted_apps"], t(59))],
    overrides: [],
    tickets: [ticket("tk", "c", "open", t(59))],
    now,
  });
  // Every person who waits for an answer comes first, however new.
  assert.deepEqual(
    items.map((i) => [i.kind, i.id]),
    [
      ["incident", "incident:late"],
      ["entry", "entry:gate"],
      ["ticket", "ticket:tk"],
      ["program", "incident:a1"],
    ],
  );
  assert.match(items[3].detail, /^TeamViewer was open/);
  // It calls staff like a person who waits: one per person, not per scan.
  assert.deepEqual(countWaitingOnStaff(raw), { waiting: 0, openHelp: 1, programs: 1 });
  assert.deepEqual(
    readAppReports(raw).others.map((i) => i.uid),
    ["b2", "b1", "c1", "d1"],
  );
});

test("a program stays open until a finished session is known", () => {
  const incidents = [app("a", "blocked_app_started", "who", t(5), "obs64.exe")];
  const programs = (sessions) =>
    readAppReports({ resumes: [], incidents, sessions }).programs.length;
  // The session read failed, timed out, or was cut and left this person out.
  assert.equal(programs([]), 1);
  assert.equal(programs([sitting("somebody-else")]), 1);
  assert.equal(programs([sitting("who", "submitted")]), 0);
  assert.equal(programs([sitting("who", "submitted"), sitting("who")]), 1);
});

test("one pop-up per program and person, however often the app repeats its list", () => {
  const reports = (...rows) =>
    programCalls({
      resumes: [],
      sessions: [sitting("p"), sitting("q")],
      incidents: rows,
    });
  const first = app("1", "blocked_app_started", "p", t(1), "TeamViewer.exe, TeamViewer.exe");
  assert.deepEqual([...reports(first)], [["incident:1", ["p\nTeamViewer"]]]);
  // The list changed: the old one is closed and a new report has both names.
  const again = app("3", "blocked_app_started", "p", t(3), "TeamViewer.exe, obs64.exe");
  assert.deepEqual(
    [...reports(first, app("2", "blocked_app_resolved", "p", t(2), "TeamViewer.exe"), again)],
    [["incident:3", ["p\nTeamViewer", "p\nOBS Studio"]]],
  );
  assert.deepEqual(
    [...reports(app("4", "media_toggle_off", "q", t(1), "x"), app("5", "system_sleep", "q", t(1), "x"))],
    [],
  );
});

test("a name from a candidate's computer is never looked up as part of an object", () => {
  const names = ["__proto__", "constructor", "toString"];
  for (const failed_details of [undefined, {}, { camera: 4 }]) {
    const row = {
      ...report("g", "dev", false, [...names, "camera"], t(0)),
      ...(failed_details && { failed_details }),
    };
    for (const name of names) assert.equal(failedDetail(row, name), "");
    assert.equal(failedDetail(row, "camera"), "");
    const [item] = mergeIssues({
      raw: { resumes: [], incidents: [], sessions: [] },
      readiness: [row],
      overrides: [],
      tickets: [],
      now,
    });
    assert.equal(item.detail, "Failed: proto, constructor, toString, camera");
  }
});

test("the gate says which check failed in words, with the app's sentence when it is sent", () => {
  const row = {
    ...report("g", "dev", false, ["restricted_apps"], t(0)),
    failed_details: { restricted_apps: "Close: TeamViewer" },
  };
  const [item] = mergeIssues({
    raw: { resumes: [], incidents: [], sessions: [] },
    readiness: [row],
    overrides: [],
    tickets: [],
    now,
  });
  assert.equal(item.detail, "Failed: programs that must be closed. Close: TeamViewer");
});

test("a connected remote desktop waits after every person and before any program", () => {
  const remote = (started_at, still_open = true) => [
    { kind: "remote_session_started", severity: "critical", started_at, still_open },
  ];
  const row = (uid, open_now, status = "active") => ({
    uid,
    login_id: uid,
    display_name: uid,
    status,
    open_now,
  });
  const merge = (sessions) =>
    mergeIssues({
      raw: {
        resumes: [],
        incidents: [
          incident("help", "open", t(59)),
          { ...incident("prog", "open", t(1)), category: "blocked_app_started", message: "Discord.exe" },
        ],
        sessions,
      },
      readiness: [],
      overrides: [],
      tickets: [],
      now,
    }).map((i) => [i.id, i.at]);
  assert.deepEqual(
    merge([
      row("prog", null),
      row("late", remote(t(50))),
      row("early", remote(t(40))),
      row("restarted", remote(t(2), false)),
      row("finished", remote(t(2)), "submitted"),
      row("newer-server", [{ kind: "something_new", severity: "critical", started_at: t(1), still_open: true }]),
    ]),
    [
      ["incident:help", t(59)],
      ["remote:early", t(40)],
      ["remote:late", t(50)],
      ["incident:prog", t(1)],
    ],
  );
  // A server that does not send the field yet changes nothing.
  assert.deepEqual(
    merge([row("prog", undefined), row("early", undefined)]).map(([id]) => id),
    ["incident:help", "incident:prog"],
  );
});
