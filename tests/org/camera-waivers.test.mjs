import assert from "node:assert/strict";
import test from "node:test";
import {
  collegesOf,
  holdsAt,
  isOneComputer,
  lengthsFor,
  minutesFor,
  NO_COLLEGE,
  ownerOf,
  sameDevice,
  serverAhead,
  waiverBody,
  waiverCheck,
  waitingComputers,
  whenLabel,
  withOwnGrants,
} from "../../src/lib/client/cameraWaivers.ts";

const MINUTE = 60_000;
const NOW = Date.UTC(2027, 0, 11, 6, 0);
const at = (minutes) => new Date(NOW + minutes * MINUTE).toISOString();

/** An id as the app makes it. */
const pc = (name) => `device-1-${name.toLowerCase()}`;
const session = (name, extra = {}) => ({
  uid: `s-${name}`,
  user_uid: `u-${name}`,
  login_id: name.toLowerCase(),
  display_name: name,
  status: "pending",
  started_at: null,
  has_entry_photo: false,
  device_fingerprint: pc(name),
  ...extra,
});
const report = (name, extra = {}) => ({
  uid: `r-${name}-${extra.created_at ?? ""}`,
  device_fingerprint: pc(name),
  display_name: name,
  os_name: "windows",
  app_version: "6.3.1",
  passed: false,
  failed_checks: ["camera"],
  created_at: at(-1),
  ...extra,
});
const grant = (name, extra = {}) => ({
  uid: `g-${name}`,
  device_fingerprint: pc(name),
  check_kind: "camera",
  reason: "Lab",
  expires_at: at(60),
  revoked: false,
  granted_by: "",
  ...extra,
});
const read = (input) =>
  waitingComputers({ sessions: [], reports: [], grants: [], now: NOW, ...input });
const names = (found) => found.waiting.map((row) => row.name);

test("until the contest ends is the time left and a quarter of an hour, rounded up", () => {
  assert.deepEqual(minutesFor("contest-end", at(100), NOW), 115);
  assert.equal(minutesFor("contest-end", new Date(NOW + 100 * MINUTE + 1), NOW), 116);
  assert.equal(minutesFor("two-hours", at(100), NOW), 120);
  assert.equal(minutesFor("contest-end", at(705), NOW), 720);
  assert.equal(minutesFor("contest-end", at(706), NOW), 720, "never above the limit");
  assert.equal(minutesFor("contest-end", at(5_000), NOW), 720);
  // The bell went between the choice and the press.
  assert.equal(minutesFor("contest-end", at(-1), NOW), 14);
  assert.equal(minutesFor("contest-end", at(-60), NOW), 1, "never below the limit");
});

test("a contest without an end, or a finished one, offers two hours only", () => {
  assert.deepEqual(lengthsFor(undefined, NOW), ["two-hours"]);
  assert.deepEqual(lengthsFor("not a date", NOW), ["two-hours"]);
  assert.deepEqual(lengthsFor(at(0), NOW), ["two-hours"]);
  assert.deepEqual(lengthsFor(at(1), NOW), ["contest-end", "two-hours"]);
});

test("a contest that ends after the longest waiver is named with the time it stops", () => {
  assert.deepEqual(holdsAt("contest-end", at(100), NOW), {
    until: NOW + 115 * MINUTE,
    tooShort: false,
  });
  // It covers the end, only not the whole quarter of an hour after it.
  assert.equal(holdsAt("contest-end", at(715), NOW).tooShort, false);
  assert.deepEqual(holdsAt("contest-end", at(721), NOW), {
    until: NOW + 720 * MINUTE,
    tooShort: true,
  });
  assert.equal(holdsAt("two-hours", at(5_000), NOW).tooShort, false);
});

test("the time of day alone is for today", () => {
  const noon = new Date(2027, 0, 11, 12, 0).getTime();
  const later = whenLabel(noon + 60 * MINUTE, noon);
  assert.match(later, /^0?1:00|^13:00/);
  const tomorrow = whenLabel(noon + 24 * 60 * MINUTE, noon);
  assert.match(tomorrow, /12/);
  assert.match(tomorrow, /Jan/);
});

test("the server's clock counts, not the laptop's", () => {
  assert.equal(serverAhead(new Date(NOW).toUTCString(), NOW - 3_600_000), 3_600_000);
  assert.equal(serverAhead(null, NOW), null);
  assert.equal(serverAhead("rubbish", NOW), null);
});

test("who is waiting in setup is listed, and nobody else", () => {
  const found = read({
    sessions: [
      session("Waiting"),
      session("Late", { status: "active", started_at: at(-1) }),
      session("Blocked"),
      session("Writing", { status: "active", has_entry_photo: true }),
      session("Entered", { status: "active" }),
      session("Finished", { status: "submitted" }),
      session("Nodevice", { device_fingerprint: "" }),
      session("Permitted"),
      session("Ready"),
    ],
    reports: [
      report("Blocked"),
      report("Entered", { passed: true, failed_checks: [] }),
      report("Ready", { passed: true, failed_checks: [] }),
    ],
    grants: [grant("Permitted")],
  });
  assert.deepEqual(names(found), ["Blocked", "Late", "Waiting"]);
  assert.equal(found.ready, 1, "through every check, waits for the start");
  assert.equal(found.noDevice, 1);
  assert.equal(found.permitted, 1);
});

test("a passed report earlier than a new block does not hide who waits before the start", () => {
  const reports = [
    report("Ready", { created_at: at(-9), passed: true, failed_checks: [] }),
    report("Ready", { created_at: at(-1) }),
  ];
  for (const order of [reports, reports.toReversed()])
    assert.deepEqual(names(read({ sessions: [session("Ready")], reports: order })), ["Ready"]);
  // After the start the same reports may belong to somebody who is writing.
  assert.deepEqual(
    names(read({ sessions: [session("Ready", { status: "active" })], reports })),
    [],
  );
});

test("only a camera waiver that still holds counts", () => {
  const listed = (grants) => names(read({ sessions: [session("Asha")], grants }));
  assert.deepEqual(listed([grant("Asha")]), []);
  assert.deepEqual(listed([grant("Asha", { revoked: true })]), ["Asha"]);
  assert.deepEqual(listed([grant("Asha", { expires_at: at(0) })]), ["Asha"]);
  assert.deepEqual(listed([grant("Asha", { check_kind: "external_display" })]), ["Asha"]);
  assert.deepEqual(listed([grant("Other")]), ["Asha"]);
});

test("one computer is listed once, with everybody who waits at it", () => {
  const found = read({
    sessions: [
      session("Bela", { device_fingerprint: "device-1-shared" }),
      session("Asha", { device_fingerprint: "device-1-shared" }),
    ],
    collegeOf: (uid) => (uid === "u-Asha" ? "North" : "South"),
  });
  assert.equal(found.waiting.length, 1);
  assert.equal(found.waiting[0].name, "Asha, Bela");
  assert.deepEqual(found.waiting[0].colleges, ["North", "South"]);
});

test("a computer that somebody is writing on is not listed", () => {
  const found = read({
    sessions: [
      session("Asha", { device_fingerprint: "device-1-shared" }),
      session("Writing", {
        device_fingerprint: "device-1-shared",
        status: "active",
        has_entry_photo: true,
      }),
    ],
  });
  assert.deepEqual(names(found), []);
  assert.equal(found.inUse, 1);
});

test("what the app reported about the camera is said, and no more", () => {
  const camera = (extra) =>
    read({ sessions: [session("Asha")], reports: extra ? [report("Asha", extra)] : [] })
      .waiting[0].camera;
  assert.equal(camera(null), "unreported");
  assert.equal(camera({}), "broken", "the API sends no detail");
  assert.equal(camera({ failed_details: {} }), "broken");
  assert.equal(camera({ failed_details: { camera: "camera unavailable" } }), "broken");
  assert.equal(camera({ failed_details: { camera: "camera unavailable (missing)" } }), "missing");
  // There is a camera: it is only not allowed, or in use.
  for (const why of ["denied", "busy", "timeout", "not ready"])
    assert.equal(
      camera({ failed_details: { camera: `camera unavailable (${why})` } }),
      "trouble",
      why,
    );
  assert.equal(camera({ failed_checks: ["external_display"] }), "unreported");
});

test("colleges come with numbers, and nobody is lost without one", () => {
  const college = {
    "u-A": "North College",
    "u-B": " north  college ",
    "u-C": "South College",
    "u-D": "",
  };
  const { waiting } = read({
    sessions: ["A", "B", "C", "D", "E"].map((name) => session(name)),
    collegeOf: (uid) => college[uid],
  });
  assert.deepEqual(collegesOf(waiting), [
    { key: "north college", label: "North College", count: 2 },
    { key: "south college", label: "South College", count: 1 },
    { key: NO_COLLEGE, label: "No college in the list", count: 2 },
  ]);
});

test("a waiver names the student and the college when they are known", () => {
  const sessions = [
    session("Asha", { status: "active" }),
    session("Bela", { device_fingerprint: "device-1-asha", status: "submitted" }),
  ];
  const collegeOf = (uid) => (uid === "u-Asha" ? "North" : "");
  assert.deepEqual(ownerOf("device-1-asha", sessions, collegeOf), {
    name: "Asha, Bela",
    login: "asha, bela",
    colleges: ["North"],
  });
  assert.equal(ownerOf("device-1-gone", sessions, collegeOf), null);
  assert.equal(ownerOf("lab-pc-7", sessions, collegeOf).name, "Not for one known computer");
  assert.equal(ownerOf("", [session("X", { device_fingerprint: "" })], collegeOf), null);
});

test("the server's spaces around a fingerprint do not make it another computer", () => {
  assert.equal(sameDevice(" device-1-1 "), "device-1-1");
  assert.deepEqual(
    names(read({ sessions: [session("Asha", { device_fingerprint: " device-1-asha" })], grants: [grant("Asha")] })),
    [],
  );
});

test("waivers of this page stay listed when the server drops the oldest", () => {
  const own = [grant("1"), grant("2"), grant("3", { expires_at: at(-1) })];
  const listed = [grant("2", { revoked: true }), grant("9")];
  assert.deepEqual(
    withOwnGrants(listed, own, NOW).map((row) => [row.uid, row.revoked]),
    [
      ["g-2", true],
      ["g-9", false],
      ["g-1", false],
      ["g-3", true],
    ],
  );
  assert.equal(withOwnGrants(listed, [], NOW), listed, "nothing to add keeps the array");
});

test("whether a request arrived is said only by a list that reaches back to it", async () => {
  const lists = [];
  const check = waiverCheck(async () => lists.shift() ?? null, (rows) => {
    const devices = new Set(rows.map((row) => row.device_fingerprint));
    return (device) => (devices.has(device) ? "done" : "open");
  });
  assert.equal(await check(), null, "no list, no answer");

  lists.push({ rows: [grant("old")], cut: "" });
  const before = await check();
  assert.equal(before("device-1-old", false), "done");
  assert.equal(before("device-1-1", false), "open");

  // Full, but it still shows a waiver from before the first request.
  lists.push({ rows: [grant("9"), grant("old")], cut: "at most 200" });
  assert.equal((await check())("device-1-1", true), "open");
  // Full of newer ones: the lost one may have dropped out.
  lists.push({ rows: [grant("9"), grant("8")], cut: "at most 200" });
  const full = await check();
  assert.equal(full("device-1-1", true), "unknown");
  assert.equal(full("device-1-1", false), "open");
  assert.equal(full("device-1-9", true), "done");
});

test("a waiver is only ever for one computer", () => {
  // The two forms that every version of the app makes.
  for (const id of [
    "3f2b8c1e-9a4d-4e7f-8b6a-0123456789ab",
    "3F2B8C1E-9A4D-4E7F-8B6A-0123456789AB",
    "device-1798700000000-k3j9x2m1q",
    "device-1798700000000-",
    " 3f2b8c1e-9a4d-4e7f-8b6a-0123456789ab ",
  ])
    assert.equal(isOneComputer(id), true, id);
  for (const id of [
    undefined, "", " ", "\t\n", "7", "device-", "device-x-1", "device-1-a b", "device-1-a\nb", "device-1-a,device-2-b",
    "3f2b8c1e-9a4d-4e7f-8b6a-0123456789abc", "3f2b8c1e-9a4d-4e7f-8b6a-0123456789ab\nx", "\u200blab-pc-7", "anything",
  ]) {
    assert.equal(isOneComputer(id), false, JSON.stringify(id));
    assert.equal(waiverBody(id, "camera", "Lab", 60), null, JSON.stringify(id));
  }
  assert.deepEqual(waiverBody(" device-1-a ", "camera", "Lab", 60), {
    device_fingerprint: "device-1-a",
    check_kind: "camera",
    reason: "Lab",
    minutes: 60,
  });
});

test("who sits at a computer that is not known is named, not listed", () => {
  const found = read({
    sessions: [
      session("Asha", { device_fingerprint: "lab-pc-7" }),
      session("Bela", { device_fingerprint: " lab-pc-8 ", status: "active" }),
      session("Charu"),
      session("Nodevice", { device_fingerprint: "" }),
    ],
  });
  assert.deepEqual(names(found), ["Charu"]);
  assert.deepEqual(found.notKnown, ["Asha", "Bela"]);
  assert.equal(found.noDevice, 1);
});
