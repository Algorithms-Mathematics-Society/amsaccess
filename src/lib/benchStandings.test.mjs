import { strict as assert } from "node:assert";
import { test } from "node:test";
import { formatSpeedup, rankBySpeedup } from "./benchStandings.ts";

const person = (uid, attempts = 1) => ({
  rank: 1, user_uid: uid, username: uid,
  cells: { A: { attempts }, B: { attempts }, C: { attempts: 0 }, D: { attempts: 0 } },
});
const run = (user_uid, problem_label, speedup, extra = {}) => ({
  user_uid, problem_label, speedup, is_baseline: false, status: "ok",
  median_ns: 1e9 / (speedup ?? 1), fallbacks: {}, completed_at: "2026-12-20T06:30:00Z", ...extra,
});

test("ranks by average speedup, not by points or name", () => {
  const ranked = rankBySpeedup([person("a"), person("b")], [run("a", "A", 2), run("b", "A", 10), run("b", "B", 4)]);
  assert.deepEqual(ranked.map((r) => [r.user_uid, r.rank]), [["b", 1], ["a", 2]]);
  assert.equal(ranked[0].speedup, (10 + 4 + 1 + 1) / 4);
});

test("a slower later submission never loses an earlier best", () => {
  const [row] = rankBySpeedup([person("a")], [run("a", "A", 3), run("a", "A", 9, { superseded: true }), run("a", "A", 5)]);
  assert.equal(row.cells.A.speedup, 9);
  assert.equal(row.cells.A.attempts, 3);
});

test("only finished timings of a person's own code count", () => {
  const [row] = rankBySpeedup([person("a")], [
    run("a", "A", 50, { status: "failed_verify" }),
    run("a", "A", 50, { fallbacks: { 1: "reference" } }),
    run("a", "A", null, { status: "queued" }),
    run(null, "A", 1, { is_baseline: true }),
  ]);
  assert.equal(row.speedup, null);
  assert.equal(row.cells.A.speedup, null);
  assert.equal(row.cells.A.timing, true);
  assert.equal(row.cells.B.timing, false);
});

test("making a problem slower costs no more than leaving it alone", () => {
  const [row] = rankBySpeedup([person("a")], [run("a", "A", 5), run("a", "B", 0.5)]);
  assert.equal(row.speedup, (5 + 1 + 1 + 1) / 4);
  assert.equal(row.cells.B.speedup, 0.5);
});

test("level people are ordered by who got there first", () => {
  const ranked = rankBySpeedup([person("a"), person("b")], [
    run("a", "A", 4, { completed_at: "2026-12-20T07:00:00Z" }),
    run("b", "A", 4, { completed_at: "2026-12-20T06:40:00Z" }),
  ]);
  assert.deepEqual(ranked.map((r) => r.user_uid), ["b", "a"]);
});

test("speedups read as multiples", () => {
  assert.equal(formatSpeedup(12.44), "12.4×");
  assert.equal(formatSpeedup(112.4), "112×");
});
