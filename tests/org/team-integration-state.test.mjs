import test from "node:test";
import assert from "node:assert/strict";

import { integrationState } from "../../src/lib/teamIntegrationState.ts";

const facts = (over = {}) => ({
  integration_passed: false,
  integration_verdict: null,
  integration_substituted: [],
  integration_failing_parts: [],
  integration_tests: null,
  revision: null,
  ...over,
});

test("own code that passes is credited, and says how much it passed", () => {
  const state = integrationState(
    facts({
      integration_passed: true,
      integration_verdict: "AC",
      integration_tests: { passed: 46, total: 46 },
      revision: 7,
    }),
  );
  assert.equal(state.label, "passing");
  assert.equal(state.tone, "pass");
  assert.equal(state.reason, "46/46 checks");
});

test("a suite that passes on reference code is not called failing", () => {
  // Every team on 3 Dec. The suite passed 46 of 46; the column said failing.
  const state = integrationState(
    facts({
      integration_passed: false,
      integration_verdict: "AC",
      integration_substituted: ["1", "2", "4"],
      integration_tests: { passed: 46, total: 46 },
      revision: 3,
    }),
  );
  assert.equal(state.label, "not credited");
  assert.equal(state.tone, "uncredited");
  assert.equal(
    state.reason,
    "suite passes (46/46 checks), but parts 1, 2, 4 ran on reference code",
  );
});

test("one borrowed part reads as singular", () => {
  const state = integrationState(
    facts({
      integration_verdict: "AC",
      integration_substituted: ["3"],
      integration_tests: { passed: 46, total: 46 },
      revision: 2,
    }),
  );
  assert.match(state.reason, /but part 3 ran on reference code/);
});

test("a suite that really fails names the part", () => {
  // Canis Major: part 3 wrong, the other three on reference code.
  const state = integrationState(
    facts({
      integration_verdict: "WA",
      integration_substituted: ["1", "2", "4"],
      integration_failing_parts: ["3"],
      integration_tests: { passed: 40, total: 46 },
      revision: 3,
    }),
  );
  assert.equal(state.label, "failing");
  assert.equal(state.tone, "fail");
  assert.equal(state.reason, "part 3 fails · 40/46 checks");
});

test("no revision is not a failure", () => {
  const state = integrationState(facts());
  assert.equal(state.label, "nothing submitted");
  assert.equal(state.tone, "none");
  assert.equal(state.reason, "");
});
