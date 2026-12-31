import assert from "node:assert/strict";
import test from "node:test";
import {
  answerFor,
  runSummary,
  sendEach,
  toRetry,
} from "../../src/lib/client/sendEach.ts";

const items = (count) =>
  Array.from({ length: count }, (_, n) => ({ key: `pc-${n}`, name: `Student ${n}` }));
const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
const nobody = async () => () => "open";
const done = { state: "done", why: "" };

/** Runs `sendEach` with quiet defaults and hands back the rows and what was sent. */
async function run(rows, options = {}) {
  const sent = [];
  const states = [];
  const result = await sendEach(rows, {
    check: nobody,
    stillNeeded: () => "",
    stopped: () => false,
    onChange: (next) => states.push(next),
    ...options,
    send: async (item) => {
      sent.push(item.key);
      return options.send ? options.send(item, sent.length) : done;
    },
  });
  return { ...result, sent, states };
}
const start = (count) =>
  items(count).map((item) => ({ item, state: "queued", why: "" }));

test("one request per computer, at most four at a time", async () => {
  let open = 0;
  let most = 0;
  const { rows, sent } = await run(start(60), {
    send: async () => {
      most = Math.max(most, ++open);
      await turn();
      open--;
      return done;
    },
  });
  assert.equal(most, 4);
  assert.equal(new Set(sent).size, 60);
  assert.equal(sent.length, 60);
  assert.deepEqual(runSummary(rows), {
    total: 60,
    done: 60,
    skipped: 0,
    left: 0,
    unknown: 0,
    settled: 60,
  });
});

test("nothing is sent when the list cannot be read first", async () => {
  const { rows, sent, checked } = await run(start(3), { check: async () => null });
  assert.equal(checked, false);
  assert.deepEqual(sent, []);
  assert.deepEqual(rows.map((row) => row.state), ["unsent", "unsent", "unsent"]);
});

test("who has one already is left out", async () => {
  const { rows, sent } = await run(start(3), {
    check: async () => (item) => (item.key === "pc-1" ? "done" : "open"),
  });
  assert.deepEqual(sent, ["pc-0", "pc-2"]);
  assert.equal(rows[1].state, "skipped");
});

test("who is not waiting any more when the turn comes is left out", async () => {
  const { rows, sent } = await run(start(6), {
    stillNeeded: (item) => (item.key === "pc-5" ? "Not in setup any more." : ""),
  });
  assert.equal(sent.length, 5);
  assert.deepEqual([rows[5].state, rows[5].why], ["skipped", "Not in setup any more."]);
});

test("a refusal is only for that computer", async () => {
  const { rows, sent } = await run(start(6), {
    send: async (item) =>
      item.key === "pc-2" ? { state: "refused", why: "Too many requests." } : done,
  });
  assert.equal(sent.length, 6);
  assert.deepEqual([rows[2].state, rows[2].why], ["refused", "Too many requests."]);
  assert.deepEqual(toRetry(rows).map((row) => row.item.key), ["pc-2"]);
});

test("an expired sign-in ends the run, and the rest says that it was not sent", async () => {
  const { rows, sent } = await run(start(60), {
    send: async (_item, n) => {
      await turn();
      return n <= 8 ? done : { state: "refused", why: "Signed out.", stop: true };
    },
  });
  assert.ok(sent.length <= 12, `${sent.length} sent`);
  const { done: ok, left } = runSummary(rows);
  assert.equal(ok, 8);
  assert.equal(left, 52);
  assert.equal(rows[59].state, "unsent");
  assert.equal(rows[59].why, "Not sent. Signed out.");
});

test("a lost answer is looked up in the list, never guessed", async () => {
  const arrived = new Set();
  let reads = 0;
  const { rows, sent } = await run(start(4), {
    check: async () => {
      reads++;
      return (item) => (arrived.has(item.key) ? "done" : "open");
    },
    send: async (item) => {
      if (item.key === "pc-0") return done;
      if (item.key === "pc-1") arrived.add(item.key);
      return { state: "unknown", why: "No answer." };
    },
  });
  assert.equal(sent.length, 4);
  assert.equal(reads, 2, "before, and after for the lost ones");
  assert.deepEqual(rows.map((row) => row.state), ["done", "done", "refused", "refused"]);
});

test("a list that cannot be read afterwards leaves it open, and trying again asks first", async () => {
  let reads = 0;
  const first = await run(start(1), {
    check: async () => (++reads === 1 ? () => "open" : null),
    send: async () => ({ state: "unknown", why: "No answer." }),
  });
  assert.equal(first.rows[0].state, "unknown");

  const offline = await run(first.rows, { check: async () => null });
  assert.deepEqual(offline.sent, []);
  assert.equal(offline.rows[0].state, "unknown", "still not known");

  const back = await run(first.rows, { check: async () => () => "done" });
  assert.deepEqual(back.sent, [], "it had arrived");
  assert.equal(back.rows[0].state, "done");
});

test("a list that does not reach back that far leaves it open", async () => {
  const { rows } = await run(start(1), {
    check: async () => (item, sent) => (sent ? "unknown" : "open"),
    send: async () => ({ state: "unknown", why: "No answer." }),
  });
  assert.equal(rows[0].state, "unknown");
});

test("a server that gives no answers is not asked three hundred times", async () => {
  const { rows, sent } = await run(start(300), {
    send: async () => {
      await turn();
      return { state: "unknown", why: "No answer." };
    },
  });
  assert.ok(sent.length < 20, `${sent.length} sent`);
  assert.equal(rows.at(-1).state, "unsent");
});

test("stopping sends nothing more", async () => {
  let stop = false;
  const { rows, sent } = await run(start(40), {
    stopped: () => stop,
    send: async (_item, n) => {
      await turn();
      if (n === 8) stop = true;
      return done;
    },
  });
  assert.ok(sent.length <= 12);
  assert.equal(rows.at(-1).why, "Not sent. You stopped it.");
});

test("trying again sends only what is left", async () => {
  const first = await run(start(5), {
    send: async (item) =>
      item.key === "pc-3" ? { state: "refused", why: "Busy." } : done,
  });
  const second = await run(first.rows);
  assert.deepEqual(second.sent, ["pc-3"]);
  assert.equal(runSummary(second.rows).done, 5);
});

test("a send that throws counts as no answer", async () => {
  const { rows } = await run(start(1), {
    send: async () => {
      throw new Error("Failed to fetch");
    },
  });
  assert.equal(rows[0].state, "refused", "the list says that nothing arrived");
});

test("what an answer of the server means", () => {
  assert.deepEqual(answerFor(200), { state: "done", why: "" });
  assert.equal(answerFor(401).stop, true);
  assert.match(answerFor(401).why, /signed out/);
  assert.equal(answerFor(403, "insufficient role").stop, true);
  assert.equal(answerFor(403).state, "refused");
  assert.deepEqual(answerFor(422, "Bad reason."), { state: "refused", why: "Bad reason." });
  assert.equal(answerFor(429).stop, true);
  assert.equal(answerFor(429).waitMs, 0, "no time is given");
  assert.equal(answerFor(429, "", "30").waitMs, 30_000);
  const at = Date.UTC(2027, 0, 11, 6, 0);
  assert.equal(answerFor(429, "", new Date(at + 90_000).toUTCString(), at).waitMs, 90_000);
  assert.equal(answerFor(429, "", new Date(at - 90_000).toUTCString(), at).waitMs, 0);
  assert.equal(answerFor(429, "", "soon").waitMs, 0);
  for (const far of ["1000000000", "Infinity", new Date(at + 86_400_000).toUTCString()])
    assert.equal(answerFor(429, "", far, at).waitMs, 300_000, far);
  assert.equal(answerFor(503, "", "30").waitMs, undefined);
  // A gateway answers for a server that may have done it.
  for (const status of [0, 500, 502, 504])
    assert.equal(answerFor(status, "Upstream request timed out.").state, "unknown", status);
});

test("a server that asks to wait gets nothing more, and the rest goes later", async () => {
  const first = await run(start(60), {
    send: async (_item, n) => {
      await turn();
      return n <= 30 ? done : answerFor(429, "", n === 31 ? "20" : null);
    },
  });
  assert.ok(first.sent.length <= 34, `${first.sent.length} sent`);
  assert.equal(first.waitMs, 20_000, "the longest time that was named");
  assert.equal(runSummary(first.rows).done, 30);
  assert.equal(first.rows[59].why, "Not sent. The server takes no more requests for now.");
  const second = await run(first.rows);
  assert.equal(second.sent.length, 30);
  assert.equal(second.waitMs, null);
  assert.equal(runSummary(second.rows).done, 60);
});
