import assert from "node:assert/strict";
import { test } from "node:test";
import { freezeLabel, freezeProblem, penaltyProblem, titleProblem } from "./contestSettings.ts";
import { withWorkAsEntry } from "./orgEntry.ts";
import { problemPatches } from "./problemEdit.ts";
import { notReady, readinessOf } from "./problemReadiness.ts";
import { rankText, sharedRanks } from "./sharedRanks.ts";

test("only an unverified Polygon problem holds up a publish", () => {
  const cp = (build_status) => ({ judge_kind: "cp", build_status });
  assert.deepEqual(
    ["ready", "pending", "building", "failed", null, "new-state"].map((s) => readinessOf(cp(s))),
    ["ready", "pending", "building", "failed", "pending", "pending"],
  );
  assert.equal(notReady([cp("ready"), { judge_kind: "cxxprobe", build_status: null }, {}]).length, 0);
  // An API that never sends the field is not evidence of a problem.
  assert.equal(notReady([{ judge_kind: "cp" }]).length, 0);
  assert.equal(notReady([cp("pending"), cp("failed"), cp("ready")]).length, 2);
});

test("settings are refused in words before they reach the API", () => {
  for (const ok of [0, 20, 240]) assert.equal(penaltyProblem(ok), "");
  for (const bad of [2.5, -1, 241, NaN]) assert.match(penaltyProblem(bad), /whole number/);
  assert.equal(freezeProblem(60), "");
  assert.match(freezeProblem(1.5), /whole number/);
  assert.equal(titleProblem(""), "");
  assert.equal(titleProblem("Derive \u0926\u094c\u0930"), "");
  assert.match(titleProblem("\u0926\u094c\u0930"), /Latin letter or digit/);
  assert.deepEqual([undefined, 0, 60].map(freezeLabel), ["Scoreboard freeze", "No freeze", "Freezes 60 min before the end"]);
});

test("a problem edit sends only what changed and moves the others last", () => {
  const list = ["A", "B", "C"].map((label, position) => ({ uid: label.toLowerCase(), label, score: 100, position }));
  const same = { label: "B", score: 100, index: 1 };
  assert.deepEqual(problemPatches(list, "b", same), []);
  assert.deepEqual(problemPatches(list, "b", { ...same, score: 200, timeLimitMs: 3000, memoryLimitMb: 0 }), [
    { uid: "b", body: { score: 200, custom_time_limit_ms: 3000, custom_memory_limit_mb: 0 } },
  ]);
  assert.deepEqual(problemPatches(list, "c", { label: "Z", score: 100, index: 0 }), [
    { uid: "c", body: { label: "Z", position: 0 } },
    { uid: "a", body: { position: 1 } },
    { uid: "b", body: { position: 2 } },
  ]);
  // Gaps left by a removed problem do not break the resulting order.
  const gaps = list.map((p, i) => ({ ...p, position: i * 5 }));
  const after = new Map(gaps.map((p) => [p.uid, p.position]));
  for (const { uid, body } of problemPatches(gaps, "a", { label: "A", score: 100, index: 2 })) after.set(uid, body.position);
  assert.deepEqual([...after].sort((x, y) => x[1] - y[1]).map(([uid]) => uid), ["b", "c", "a"]);
});

test("equal ranks are marked, single ones are not", () => {
  const shared = sharedRanks([1, 2, 2, 4].map((rank) => ({ rank })));
  assert.deepEqual([1, 2, 4, undefined].map((r) => rankText(r, shared)), ["1", "=2", "4", ""]);
});

test("a judged attempt proves entry when the session list was cut short", () => {
  const row = (user_uid, attempts) => ({ user_uid, solved: 0, score: 0, cells: { A: { attempts } } });
  const keys = withWorkAsEntry(new Set(["uid:quiet"]), [row("worked", 1), row("idle", 0)]);
  assert.deepEqual([...keys], ["uid:quiet", "uid:worked"]);
});
