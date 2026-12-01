import test from "node:test";
import assert from "node:assert/strict";

import { trendPoints, trendTeams } from "./benchmarkTrend.ts";

const cur = "aaa";
const run = (o) => ({
  team: "A",
  revision: 1,
  status: "ok",
  median_ns: 1e6,
  input_sha256: cur,
  ...o,
});

test("only ok, settled, current-input runs with a median count", () => {
  const runs = [
    run({ revision: 1 }),
    run({ revision: 2, status: "failed" }),
    run({ revision: 3, pending_remeasurement: true }),
    run({ revision: 4, superseded: true }),
    run({ revision: 5, median_ns: null }),
    run({ revision: 6, input_sha256: "bbb" }),
  ];
  assert.deepEqual(
    trendPoints(runs, "A", cur).map((r) => r.revision),
    [1],
  );
});

test("points are sorted by revision", () => {
  const runs = [
    run({ revision: 3 }),
    run({ revision: 1 }),
    run({ revision: 2 }),
  ];
  assert.deepEqual(
    trendPoints(runs, "A", cur).map((r) => r.revision),
    [1, 2, 3],
  );
});

test("teams list only teams with points; other-input teams excluded", () => {
  const runs = [
    run({ team: "B" }),
    run({ team: "C", input_sha256: "bbb" }),
    run({ team: "B", revision: 2 }),
  ];
  assert.deepEqual(trendTeams(runs, cur), ["B"]);
  assert.deepEqual(trendPoints(runs, "C", cur), []);
  assert.deepEqual(trendTeams(runs, null), []);
});

test("only the last 30 revisions are kept", () => {
  const runs = Array.from({ length: 40 }, (_, i) => run({ revision: i + 1 }));
  const pts = trendPoints(runs, "A", cur);
  assert.equal(pts.length, 30);
  assert.equal(pts[0].revision, 11);
  assert.equal(pts[29].revision, 40);
});
