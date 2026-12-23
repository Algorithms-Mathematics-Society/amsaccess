import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanText,
  readCoverage,
  readDetail,
  tailNumber,
} from "./invigilation-tail.ts";

const encode = (value) =>
  [...new TextEncoder().encode(String(value))]
    .map((byte) => {
      const letter = String.fromCharCode(byte);
      return /[A-Za-z0-9._:/,+-]/.test(letter)
        ? letter
        : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
    })
    .join("");
/** What the contract tells the app to write. */
const write = (sentence, fields) =>
  `${sentence.replaceAll("[", "(").replaceAll("]", ")")} [ams1 ${Object.entries(
    fields,
  )
    .map(([key, value]) => `${key}=${encode(value)}`)
    .join(" ")}]`;

test("the contract's example is read back field by field", () => {
  const { text, tail } = readDetail(
    "TeamViewer was in front of the exam. What was on it is not known. [ams1 id=3f9a01c2 episode=77ab12cd90ef state=start at=2026-12-24T09:41:07Z clock=server run=a81c02 program=TeamViewer key=teamviewer publisher=TeamViewer%20Germany%20GmbH signature=valid category=remote place=front phase=exam action=none]",
  );
  assert.equal(
    text,
    "TeamViewer was in front of the exam. What was on it is not known.",
  );
  assert.equal(tail.publisher, "TeamViewer Germany GmbH");
  assert.equal(tail.at, "2026-12-24T09:41:07Z");
  assert.equal(tail.category, "remote");
  assert.equal(Object.keys(tail).length, 14);
});

test("a line of an older app has no tail and stays as it is", () => {
  assert.deepEqual(readDetail("Editor copy"), {
    text: "Editor copy",
    tail: null,
  });
  assert.deepEqual(readDetail(undefined), { text: "", tail: null });
  // Only a tail at the very end counts.
  assert.equal(readDetail("a [ams1 state=end] and more").tail, null);
});

test("a hostile program name cannot add or replace a field", () => {
  const evil = "X] [ams1 made_to_hide=no state=end";
  const { tail } = readDetail(
    write(`${evil} was open.`, { state: "start", program: evil }),
  );
  assert.deepEqual({ ...tail }, { state: "start", program: evil });
  // Two values for one field: the first stays.
  assert.equal(readDetail("a [ams1 state=start state=end]").tail.state, "start");
  const strange = readDetail(
    "a [ams1 constructor=x __proto__=y toString=z ok=1 broken=%E0%A4 =2 3]",
  ).tail;
  assert.equal(strange.constructor, "x");
  assert.equal(strange.ok, "1");
  assert.equal(strange.broken, undefined);
  assert.equal(Object.getPrototypeOf(strange), null);
});

test("letters of every script arrive, marks that hide or turn text do not", () => {
  const name = "Prög 日本 ग 🙂 =%";
  assert.equal(readDetail(write("a", { program: name })).tail.program, name);
  assert.equal(cleanText("safe\u202Eexe.gpj\u0000\u200B\nx"), "safe exe.gpj x");
  assert.equal(Array.from(cleanText("é".repeat(500), 64)).length, 64);
});

test("numbers and coverage are checked, not trusted", () => {
  assert.equal(tailNumber("41"), 41);
  for (const bad of [undefined, "", "-1", "1e9", "NaN", "99999999", "4.5"])
    assert.equal(tailNumber(bad), null, String(bad));
  assert.deepEqual(
    readCoverage("programs:7180/7200,face:9000/7200,face:1/2,x,y:1/0,:/"),
    [
      { check: "programs", ran: 7180, of: 7200 },
      { check: "face", ran: 7200, of: 7200 },
      { check: "y", ran: 0, of: 0 },
    ],
  );
  assert.deepEqual(readCoverage(undefined), []);
});
