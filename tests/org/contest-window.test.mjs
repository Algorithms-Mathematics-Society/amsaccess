import assert from "node:assert/strict";
import test from "node:test";
import { NO_EDITS, plannedWindow, toLocalInput, windowEffect } from "../../src/lib/client/contestWindow.ts";

const contest = { starts_at: "2026-12-26T09:00:25.000Z", ends_at: "2026-12-26T12:00:25.000Z" };
const later = "2026-12-26T14:30:00.000Z";

test("an untouched form saves the exact times the contest has now", () => {
  const kept = { ...contest, startsMoved: false, endsMoved: false };
  assert.deepEqual(plannedWindow(contest, NO_EDITS), kept);
  // Set back to the minute it shows: still the same instant, seconds included.
  assert.deepEqual(
    plannedWindow(contest, { starts: toLocalInput(contest.starts_at), ends: toLocalInput(contest.ends_at) }),
    kept,
  );
});

test("an untouched field follows a contest that moved meanwhile", () => {
  const moved = { starts_at: "2026-12-26T08:00:00.000Z", ends_at: "2026-12-26T11:00:00.000Z" };
  const next = plannedWindow(moved, { starts: null, ends: toLocalInput(later) });
  assert.deepEqual(next, { starts_at: moved.starts_at, ends_at: later, startsMoved: false, endsMoved: true });
});

test("a cleared field or an end before the start cannot be saved", () => {
  assert.equal(plannedWindow(contest, { starts: "", ends: null }), null);
  assert.equal(plannedWindow(contest, { starts: null, ends: "" }), null);
  assert.equal(plannedWindow(contest, { starts: toLocalInput(later), ends: null }), null);
  assert.equal(plannedWindow(contest, { starts: null, ends: toLocalInput("2026-12-26T09:00:00Z") }), null);
});

test("the question says when new times stop or start a contest at once", () => {
  const at = (iso) => Date.parse(iso);
  assert.equal(windowEffect(true, contest, at("2026-12-26T10:00:00Z")), "");
  assert.match(windowEffect(true, contest, at("2026-12-26T13:00:00Z")), /ends the contest now/);
  assert.match(windowEffect(true, contest, at("2026-12-26T08:00:00Z")), /stops the contest until then/);
  assert.match(windowEffect(false, contest, at("2026-12-26T10:00:00Z")), /live as soon as you save/);
  assert.equal(windowEffect(false, contest, at("2026-12-26T08:00:00Z")), "");
  assert.equal(windowEffect(false, contest, at("2026-12-26T13:00:00Z")), "");
});
