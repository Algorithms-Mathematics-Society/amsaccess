import { strict as assert } from "node:assert";
import { test } from "node:test";
import { claimSlot, getState, getMeetLinks, setMeetLink } from "./interviewStore.ts";

test("only the first of two claimants wins a slot; re-claim is idempotent", async () => {
  assert.deepEqual(await claimSlot("u1", "2000-A"), { ok: true, slotId: "2000-A" });
  assert.deepEqual(await claimSlot("u2", "2000-A"), { ok: false, reason: "taken" });
  assert.deepEqual(await claimSlot("u1", "2000-A"), { ok: true, slotId: "2000-A" });
});

test("concurrent claims produce exactly one winner", async () => {
  const results = await Promise.all(["a", "b", "c", "d"].map((u) => claimSlot(u, "2015-B")));
  assert.equal(results.filter((r) => r.ok).length, 1);
});

test("moving to a free slot releases the old one", async () => {
  await claimSlot("m1", "2030-A");
  assert.equal((await claimSlot("m1", "2030-B")).ok, true);
  const state = await getState("m1");
  assert.equal(state.mySlotId, "2030-B");
  assert.equal(state.taken["2030-A"], false);
  assert.equal((await claimSlot("m2", "2030-A")).ok, true);
});

test("a failed move keeps the old slot; invalid ids rejected", async () => {
  await claimSlot("k1", "2045-A");
  await claimSlot("k2", "2045-B");
  assert.deepEqual(await claimSlot("k1", "2045-B"), { ok: false, reason: "taken" });
  assert.equal((await getState("k1")).mySlotId, "2045-A");
  assert.deepEqual(await claimSlot("k1", "nope"), { ok: false, reason: "invalid" });
});

test("meet links validate http(s)", async () => {
  await setMeetLink("A", "https://meet.google.com/abc");
  assert.equal((await getMeetLinks()).A, "https://meet.google.com/abc");
  await assert.rejects(setMeetLink("B", "javascript:alert(1)"));
});

test("eligibility: normalizes, matches, and fails closed when empty", async () => {
  const { setEligible, getEligible, isEligible } = await import("./interviewStore.ts");
  assert.equal(await isEligible("a@x.com"), false);
  // A finalist is known by their slip's login id, not an email, so a bare
  // id ("ams-0412") is kept; blanks and anything with whitespace are not.
  await setEligible([" A@X.com ", "a@x.com", "b@y.org", "", "AMS-0412", "two words"]);
  assert.deepEqual(await getEligible(), ["a@x.com", "ams-0412", "b@y.org"]);
  assert.equal(await isEligible("ams-0412"), true);
  assert.equal(await isEligible("A@x.com"), true);
  assert.equal(await isEligible("c@z.com"), false);
  assert.equal(await isEligible(null), false);
  await setEligible([]);
  assert.equal(await isEligible("a@x.com"), false);
});
