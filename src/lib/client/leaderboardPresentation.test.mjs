import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  presentationColumns,
  presentationRows,
} from "./leaderboardPresentation.ts";
import { groupLeaderboardByEntry } from "./orgEntry.ts";

const board = (count) =>
  Array.from({ length: count }, (_, i) => ({
    rank: i + 1,
    user_uid: `u${i + 1}`,
    username: `user-${i + 1}`,
    display_name: `Person ${i + 1}`,
    solved: 30 - i,
    penalty: 100 + i,
    score: 3000 - i * 100,
    partial: 0,
    cells: {},
  }));
const idle = (row) => ({ ...row, solved: 0, score: 0, penalty: 0 });
const keys = (rows) => new Set(rows.map((row) => `uid:${row.user_uid}`));
const nobody = new Map();
const present = (rows, entered = keys(rows), people = nobody, mode = "ams", entryLoaded = true) =>
  presentationRows(rows, entered, people, mode, entryLoaded);

test("an empty board presents no rows", () => {
  assert.deepEqual(present([]), []);
});

test("short boards show what exists and long ones stop at ten", () => {
  for (const [size, shown] of [
    [3, 3],
    [10, 10],
    [25, 10],
  ]) {
    const rows = present(board(size));
    assert.equal(rows.length, shown);
    assert.equal(rows[0].name, "Person 1");
    assert.equal(rows[0].rank, "01");
    assert.equal(rows.at(-1).name, `Person ${shown}`);
    assert.equal(rows.at(-1).rank, String(shown).padStart(2, "0"));
  }
});

test("equal results keep the server's order and the table's running places", () => {
  const rows = board(4).map((row) => ({ ...row, solved: 2, score: 200, penalty: 9 }));
  const shown = present(rows);
  assert.deepEqual(shown.map((r) => r.uid), ["u1", "u2", "u3", "u4"]);
  assert.deepEqual(shown.map((r) => r.rank), ["01", "02", "03", "04"]);
});

test("people who never entered hold no place, even ranked above entrants", () => {
  // Zero scores tie and the server breaks the tie by username, so absentees
  // can sit above people who entered and have not scored yet.
  const rows = board(25).map((row, i) => (i < 3 ? row : idle(row)));
  const entrants = rows.filter((_, i) => i < 3 || i % 2 === 0);
  const entered = keys(entrants);
  const shown = present(rows, entered);
  assert.deepEqual(
    shown.map((r) => r.uid),
    entrants.slice(0, 10).map((r) => r.user_uid),
  );
  // Same people, same order as the top of the console table.
  assert.deepEqual(
    shown.map((r) => r.uid),
    groupLeaderboardByEntry(rows, entered)
      .slice(0, 10)
      .map(({ row }) => row.user_uid),
  );
  assert.deepEqual(shown.map((r) => r.rank).slice(0, 4), ["01", "02", "03", "04"]);
});

test("absentees do not fill the places left when few people entered", () => {
  const rows = board(25).map(idle);
  assert.equal(present(rows, keys(rows.slice(5, 8))).length, 3);
});

test("once entry is known, a scorer who never entered holds no place", () => {
  const rows = board(3);
  const entered = keys([rows[0], rows[2]]);
  assert.deepEqual(
    present(rows, entered).map((r) => [r.uid, r.rank]),
    [["u1", "01"], ["u3", "02"]],
  );
});

test("a scorer keeps their place while entry status is missing", () => {
  const rows = board(5);
  rows[3] = { ...idle(rows[3]), cells: { A: { attempts: 2 } } };
  rows[4] = idle(rows[4]);
  assert.deepEqual(
    present(rows, new Set(), nobody, "ams", false).map((r) => r.uid),
    ["u1", "u2", "u3", "u4"],
  );
});

test("a missing display name falls back to the username", () => {
  const rows = board(4);
  rows[0].display_name = "";
  rows[1].display_name = "   ";
  rows[2].display_name = null;
  delete rows[3].display_name;
  assert.deepEqual(
    present(rows).map((r) => r.name),
    ["user-1", "user-2", "user-3", "user-4"],
  );
});

test("college comes from the roster and is blank when unknown", () => {
  const rows = board(4);
  const people = new Map([
    ["u1", { college: "IIT Bombay" }],
    ["u2", { college: "" }],
    ["u3", {}],
  ]);
  assert.deepEqual(
    present(rows, keys(rows), people).map((r) => r.college),
    ["IIT Bombay", "", "", ""],
  );
});

test("score columns follow what each scoring mode ranks by", () => {
  const labels = (mode) => presentationColumns(mode).map((c) => c.label);
  const values = (mode) => present(board(1), undefined, nobody, mode)[0].values;
  assert.deepEqual(labels("icpc"), ["Solved", "Penalty"]);
  assert.deepEqual(labels("ioi"), ["Score", "Penalty"]);
  for (const mode of ["ams", null, "something-new"]) {
    assert.deepEqual(labels(mode), ["Score", "Solved", "Penalty"]);
    assert.deepEqual(values(mode), [3000, 30, 100]);
  }
  assert.deepEqual(labels(undefined), ["Score", "Solved", "Penalty"]);
  assert.deepEqual(values("icpc"), [30, 100]);
  assert.deepEqual(values("ioi"), [3000, 100]);
});
