// What the running site really sends: Next puts its header rules and the
// headers of a route together, so the unit test of the rules is not enough.
import assert from "node:assert/strict";
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const uid = "11111111-1111-4111-8111-111111111111";
const cache = async (path) =>
  (await fetch(`${base}/api/${path}`)).headers.get("cache-control");

for (const path of [
  "auth/me",
  "contest/submissions",
  "finals/interviews",
  "firms/talent",
  "hidden-version/ascent-finals/passes",
  "org/contests",
  `org/contests/${uid}/participants`,
  `org/students/${uid}/photo`,
  `org/students/${uid}/invigilation/flag/${uid}`,
  `org/submissions/${uid}/source`,
])
  assert.equal(await cache(path), "private, no-store", path);
assert.notEqual(await cache("health"), "private, no-store");
console.log("PASS: answers about people and contests are never kept");
