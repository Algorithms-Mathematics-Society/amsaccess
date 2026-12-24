import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  presentationBasis,
  presentationColumns,
  presentationNeedsMore,
  presentationRoom,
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

test("people who never entered hold no place", () => {
  const rows = board(25);
  const entrants = rows.filter((_, i) => i % 2 === 0);
  const entered = keys(entrants);
  const shown = present(rows, entered);
  // Same people, same order as the top of the console table.
  assert.deepEqual(
    shown.map((r) => r.uid),
    groupLeaderboardByEntry(rows, entered)
      .slice(0, 10)
      .map(({ row }) => row.user_uid),
  );
  assert.deepEqual(shown.map((r) => r.rank).slice(0, 3), ["01", "02", "03"]);
});

test("a place is earned by a score, never by username order", () => {
  const tried = (row) => ({ ...idle(row), partial: 0.5, cells: { A: { attempts: 3 } } });
  const rows = board(12).map((row, i) => (i < 2 ? row : i < 5 ? tried(row) : idle(row)));
  assert.deepEqual(present(rows).map((r) => r.uid), ["u1", "u2"]);
  assert.deepEqual(present(rows.slice(2)), []);
});

test("the room counts who started, tried and scored, and only them", () => {
  const rows = board(6).map((row, i) => ({
    ...(i < 1 ? row : idle(row)),
    cells: i < 3 ? { A: { attempts: 2 }, B: { attempts: 1 } } : {},
  }));
  const entered = keys(rows.slice(0, 5));
  assert.deepEqual(presentationRoom(rows, entered, true), {
    started: 5,
    tried: 2,
    scored: 1,
    attempts: 9,
  });
  assert.deepEqual(presentationRoom(rows, new Set(), false), {
    started: 3,
    tried: 2,
    scored: 1,
    attempts: 9,
  });
  assert.equal(presentationRoom([], new Set(), true).started, 0);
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
  assert.deepEqual(labels("icpc"), ["Solved", "Attempts", "Penalty"]);
  assert.deepEqual(labels("ioi"), ["Score", "Attempts", "Reached (min)"]);
  for (const mode of ["ams", null, "something-new"]) {
    assert.deepEqual(labels(mode), ["Score", "Solved", "Attempts", "Penalty"]);
    assert.deepEqual(values(mode), [3000, 30, 0, 100]);
  }
  assert.deepEqual(labels(undefined), ["Score", "Solved", "Attempts", "Penalty"]);
  assert.deepEqual(values("icpc"), [30, 0, 100]);
  assert.deepEqual(values("ioi"), [3000, 0, 100]);
});

test("a benchmarking round shows the average and every problem's speedup", () => {
  const labels = ["A", "B", "C"];
  const rows = [
    { ...board(1)[0], solved: 2, score: 0, speedup: 6.5, cells: { A: { attempts: 1, speedup: 12.5 }, B: { attempts: 1, speedup: null, timing: true }, C: { attempts: 0 } } },
    // Accepted, but nothing timed yet: no place.
    { ...board(2)[1], solved: 4, score: 400, speedup: null, cells: { A: { attempts: 1, timing: true } } },
  ];
  assert.deepEqual(presentationColumns("bench", labels).map((c) => c.label), ["Average", "A", "B", "C"]);
  const shown = presentationRows(rows, keys(rows), nobody, "bench", true, labels);
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0].values, [{ speedup: 6.5 }, { speedup: 12.5 }, "timing", "–"]);
  assert.deepEqual(presentationRoom(rows, keys(rows), true), { started: 2, tried: 1, scored: 1, attempts: 3 });
});

test("icpc and ioi show the API's shared ranks and never renumber", () => {
  const rows = board(4).map((row, i) => ({ ...row, rank: [1, 2, 2, 4][i] }));
  for (const mode of ["icpc", "ioi"]) {
    assert.deepEqual(present(rows, undefined, nobody, mode).map((r) => r.rank), ["01", "=02", "=02", "04"]);
    // A person the session list missed leaves a gap rather than a new number.
    assert.deepEqual(present(rows, keys([rows[0], rows[3]]), nobody, mode).map((r) => r.rank), ["01", "04"]);
  }
  assert.deepEqual(present(rows).map((r) => r.rank), ["01", "02", "03", "04"]);
});

test("a server that only counts its rows leaves no gap on the projector", () => {
  // Today's server numbers every row, also people this board leaves out.
  const rows = board(3);
  for (const mode of ["icpc", "ioi"])
    assert.deepEqual(present(rows, keys([rows[0], rows[2]]), nobody, mode).map((r) => r.rank), ["01", "02"]);
});

test("the line under the board explains ties and who the cut left out", () => {
  const rows = board(12).map((row, i) => ({ ...row, rank: i < 9 ? i + 1 : 10 }));
  const basis = (r, mode) => presentationBasis(r, keys(r), mode, true);
  assert.equal(basis(rows, "icpc"), "Ranked by problems solved, then penalty \u00b7 = marks a shared rank \u00b7 2 more at rank 10");
  assert.equal(basis(board(3), "ioi"), "Ranked by total score, then who reached it first");
  assert.equal(basis(rows, "ams"), "");
});

// Ranks as the API shares them, and a page of the board as it sends one.
const tiedBoard = (from, to, size) =>
  board(size).map((row, i) => ({
    ...row,
    solved: 5,
    score: 500,
    rank: i + 1 >= from && i + 1 <= to ? from : i + 1,
  }));
const page = (rows, limit) => {
  const shown = rows.slice(0, limit);
  const rank = shown.at(-1).rank;
  return [shown, { rank, sharing: rows.filter((row) => row.rank === rank).length }];
};
const both = (rows, lastRank, entered = keys(rows)) => [
  presentationRows(rows, entered, nobody, "icpc", true, [], lastRank).map((r) => r.rank),
  presentationBasis(rows, entered, "icpc", true, lastRank),
];

test("a page of the board shows the same ties as the whole of it", () => {
  for (const [from, to] of [[10, 11], [9, 12], [10, 30], [10, 31], [8, 400], [11, 60], [5, 6], [1, 500]]) {
    const whole = tiedBoard(from, to, 500);
    const expected = both(whole);
    for (const limit of [10, 11, 30])
      assert.deepEqual(both(...page(whole, limit)), expected, `${from} to ${to}, page of ${limit}`);
  }
  const [ranks, basis] = both(...page(tiedBoard(10, 400, 500), 30));
  assert.equal(ranks[9], "=10");
  assert.match(basis, /390 more at rank 10$/);
});

test("somebody on the page who never entered is not counted in a tie", () => {
  const whole = tiedBoard(10, 11, 500);
  const entered = keys(whole.filter((row) => row.user_uid !== "u11"));
  assert.deepEqual(both(...page(whole, 11), entered), both(whole, undefined, entered));
  assert.equal(both(...page(whole, 11), entered)[0][9], "10");
});

test("a page asks for more only when places are open and scores may follow", () => {
  const rows = board(30);
  assert.equal(presentationNeedsMore(rows, keys(rows), true), false);
  assert.equal(presentationNeedsMore(rows, keys(rows.slice(0, 9)), true), true);
  assert.equal(presentationNeedsMore([...rows.slice(0, 9), idle(rows[9])], keys(rows), true), false);
  assert.equal(presentationNeedsMore([], new Set(), true), false);
});
