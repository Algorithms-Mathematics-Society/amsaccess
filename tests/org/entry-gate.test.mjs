import assert from "node:assert/strict";
import test from "node:test";
import {
  gateDoubts,
  SETUP_CHECKS,
  stoppedInSetup,
  UNREAD_GATE,
} from "../../src/lib/client/entryGate.ts";
import { gateCheckLabel } from "../../src/lib/invigilation-words.ts";
import { readWholeList, totalCount } from "../../src/lib/client/wholeList.ts";

const rows = (from, to) =>
  Array.from({ length: to - from }, (_, i) => ({ uid: `r${from + i}` }));
const uids = (list) => list.map((row) => row.uid);

/** An API that holds `all`, newest first, and says how many there are. */
function server(all, most = 500) {
  const asked = [];
  return {
    asked,
    page: async (offset) => {
      asked.push(offset);
      return { rows: all.slice(offset, offset + most), total: all.length };
    },
  };
}
const options = { what: "device reports", most: 500 };

test("a list longer than one page is read to its end", async () => {
  const all = rows(0, 1_200);
  const api = server(all);
  assert.deepEqual(await readWholeList(api.page, options), {
    rows: all,
    cut: "",
  });
  assert.deepEqual(api.asked, [0, 500, 1_000]);
});

test("an API that keeps sending the same 100 of 5,000 rows is reported as cut", async () => {
  const list = await readWholeList(
    async () => ({ rows: rows(0, 100), total: 5_000 }),
    options,
  );
  assert.equal(list.rows.length, 100);
  assert.equal(
    list.cut,
    "Only 100 of 5,000 device reports could be read just now",
  );
});

test("without a total, a full list counts as cut and a shorter one does not", async () => {
  const read = (count) =>
    readWholeList(async () => ({ rows: rows(0, count), total: null }), options);
  assert.equal((await read(499)).cut, "");
  assert.equal(
    (await read(500)).cut,
    "The server lists at most 500 device reports",
  );
});

test("a poll of a growing list reads only what is new", async () => {
  const old = rows(100, 5_000);
  const api = server(rows(98, 5_000));
  const list = await readWholeList(api.page, { ...options, known: old });
  assert.deepEqual(api.asked, [0]);
  assert.deepEqual(uids(list.rows), uids(rows(98, 5_000)));

  const same = server(old);
  assert.equal(
    (await readWholeList(same.page, { ...options, known: old })).rows,
    old,
    "nothing new keeps the same array",
  );
});

test("known rows are not trusted when they do not add up", async () => {
  // Rows are missing between the two reads, or some were removed.
  for (const known of [rows(700, 1_200), rows(400, 1_300), rows(0, 1_201)]) {
    const list = await readWholeList(server(rows(0, 1_200)).page, {
      ...options,
      known,
    });
    assert.deepEqual(uids(list.rows), uids(rows(0, 1_200)));
    assert.equal(list.cut, "");
  }
});

test("the total comes from the header, and its absence is not zero", () => {
  const answer = (headers) => totalCount(new Response("[]", { headers }));
  assert.equal(answer({ "X-Total-Count": "0" }), 0);
  assert.equal(answer({ "X-Total-Count": "5000" }), 5_000);
  assert.equal(answer({}), null);
  assert.equal(answer({ "X-Total-Count": "many" }), null);
});

test("each list that failed or is cut is named, one at a time", () => {
  const good = { rows: [], cut: "", loaded: true, failed: false };
  const gate = { readiness: good, overrides: good };
  assert.deepEqual(gateDoubts(gate), []);
  assert.deepEqual(gateDoubts(UNREAD_GATE), [], "still loading");
  const cases = [
    [{ readiness: { ...good, failed: true } }, /^Device checks could not be refreshed/],
    [
      { readiness: { ...good, loaded: false, failed: true } },
      /^Device checks could not be loaded, so nobody blocked/,
    ],
    [{ readiness: { ...good, cut: "Only 1 of 2 reports" } }, /^Only 1 of 2 reports, newest first\. A computer that was blocked/],
    [{ overrides: { ...good, failed: true } }, /^Waivers could not be refreshed/],
    [{ overrides: { ...good, loaded: false, failed: true } }, /^Waivers could not be loaded/],
    [{ overrides: { ...good, cut: "Only 1 of 2 waivers" } }, /^Only 1 of 2 waivers, newest first\. A computer with an older waiver/],
  ];
  for (const [change, expected] of cases) {
    const doubts = gateDoubts({ ...gate, ...change });
    assert.equal(doubts.length, 1);
    assert.match(doubts[0], expected);
  }
});

const person = (extra = {}) => ({
  uid: "s1",
  display_name: "Asha",
  status: "pending",
  device_fingerprint: "device-1",
  has_entry_photo: false,
  ...extra,
});
const sent = (extra = {}) => ({
  uid: "r1",
  display_name: "Asha",
  device_fingerprint: "device-1",
  passed: true,
  failed_checks: [],
  ...extra,
});
const gateWith = (rows, extra = {}) => ({
  ...UNREAD_GATE,
  readiness: { rows, cut: "", loaded: true, failed: false, ...extra },
});
const stopped = (row, gate = gateWith([])) =>
  stoppedInSetup([row], gate).has(row.uid);

test("a check can be waived for a session that is still in setup", () => {
  assert.equal(stopped(person()), true, "before the start");
  // Whoever begins setup after the start is active from the first step on.
  assert.equal(stopped(person({ status: "active" })), true, "after the start");
});

test("a session in the exam, or over, offers no waiver", () => {
  const active = person({ status: "active" });
  assert.equal(stopped({ ...active, has_entry_photo: true }), false);
  assert.equal(stopped(active, gateWith([sent()])), false, "entered, no photo");
  for (const status of ["submitted", "terminated", "abandoned"])
    assert.equal(stopped(person({ status })), false, status);
});

test("without a fingerprint there is no device to waive for", () => {
  assert.equal(stopped(person({ device_fingerprint: "" })), false);
  assert.equal(stopped(person({ device_fingerprint: undefined })), false);
});

test("who has a failed report is waived there, not twice", () => {
  const failed = sent({ passed: false, failed_checks: ["camera"] });
  assert.equal(stopped(person(), gateWith([failed])), false);
  assert.equal(stopped(person({ status: "active" }), gateWith([failed])), false);
  // A shared computer: the report of the person before says nothing about this one.
  const other = { ...failed, display_name: "Ravi" };
  assert.equal(stopped(person(), gateWith([other])), true);
  assert.equal(
    stopped(person({ status: "active" }), gateWith([sent({ display_name: "Ravi" })])),
    true,
  );
});

test("while the reports load nothing is offered; when they fail it still is", () => {
  assert.equal(stopped(person(), UNREAD_GATE), false);
  assert.equal(
    stopped(person(), gateWith([], { loaded: false, failed: true })),
    true,
  );
});

test("the checks of setup go by the names the app asks for, each with its label", () => {
  assert.deepEqual(SETUP_CHECKS, ["camera", "external_display", "restricted_apps"]);
  assert.deepEqual(SETUP_CHECKS.map(gateCheckLabel), [
    "camera",
    "second screen",
    "programs that must be closed",
  ]);
});
