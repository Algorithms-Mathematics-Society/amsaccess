import assert from "node:assert/strict";
import test from "node:test";
import { readRosterCounts, rosterSize } from "../../src/lib/client/rosterCounts.ts";

const plan = { ready: 2, holders: 3, no_email: 1, no_credential: 4, revoked: 1 };

test("a roster is everyone the credential plan counts", () => {
  assert.equal(rosterSize(plan), 11);
  assert.equal(rosterSize({ ready: 0, holders: 0, no_email: 0, no_credential: 0 }), 0);
});

test("an answer that is not a plan is unknown, never an empty roster", () => {
  for (const bad of [null, undefined, [], {}, "0", { ...plan, ready: null }, { ...plan, revoked: "1" }, { ...plan, holders: -1 }])
    assert.equal(rosterSize(bad), null, JSON.stringify(bad));
});

test("each roster is read on its own", async () => {
  const answers = {
    "/api/org/contests/a/credentials": () => Response.json(plan),
    "/api/org/contests/b/credentials": () => Response.json({ error: "no" }, { status: 403 }),
    "/api/org/contests/c/credentials": () => Response.json({ error: "down" }, { status: 502 }),
    "/api/org/contests/d/credentials": () => { throw new Error("offline"); },
    "/api/org/contests/e/credentials": () => new Response("<html>"),
  };
  const counts = await readRosterCounts(["a", "b", "c", "d", "e"], async (url) => answers[url]());
  assert.deepEqual(counts, { people: { a: 11 }, hidden: 1, failed: 3 });
});
