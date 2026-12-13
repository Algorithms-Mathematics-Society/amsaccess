import test from "node:test";
import assert from "node:assert/strict";
import { withRetryAfter } from "../../src/lib/client/retryAfter.ts";

// The sign-in routes answer 429 and 503 with Retry-After. The form shows the
// wait when the header is a usable number of seconds, and otherwise keeps the
// message it was sent.
const busy = "Sign-in is busy. Wait a few seconds and try again.";

test("a usable Retry-After is shown as the wait", () => {
  assert.equal(withRetryAfter(busy, "5"), "Sign-in is busy. Try again in 5 seconds.");
  assert.equal(withRetryAfter(busy, " 1 "), "Sign-in is busy. Try again in 1 second.");
  assert.equal(
    withRetryAfter("Too many attempts. Try again shortly.", "42"),
    "Too many attempts. Try again in 42 seconds.",
  );
  assert.equal(withRetryAfter(busy, "300"), "Sign-in is busy. Try again in 300 seconds.");
  // A message with no sentence break keeps all of its words.
  assert.equal(withRetryAfter("Busy", "5"), "Busy. Try again in 5 seconds.");
});

test("absent, invalid or implausible values keep the message as sent", () => {
  for (const header of [
    null,
    undefined,
    "",
    "0",
    "-5",
    "1.5",
    "5s",
    "abc",
    "1e3",
    "301",
    "86400",
    "99999999999999999999",
    "Wed, 21 Oct 2026 07:28:00 GMT",
  ])
    assert.equal(withRetryAfter(busy, header), busy, String(header));
});
