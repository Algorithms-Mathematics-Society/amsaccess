import test from "node:test";
import assert from "node:assert/strict";
import { highlight } from "../src/components/live/highlight.ts";
import { problems } from "../src/components/live/problems.ts";

test("colouring never changes the code", () => {
  for (const source of [...problems.map((p) => p.code), "", "\n\n", 'a "unclosed \'x', "  // only a comment\t"]) {
    const shown = highlight(source).map((line) => line.map((token) => token.text).join("")).join("\n");
    assert.equal(shown, source);
  }
});

test("keywords, types, comments and text are told apart", () => {
  const kinds = highlight("int n = 10; // hi\ncout << '\\n';").map((line) => Object.fromEntries(line.map((t) => [t.text.trim(), t.kind])));
  assert.equal(kinds[0].int, "keyword");
  assert.equal(kinds[0]["10"], "number");
  assert.equal(kinds[0]["// hi"], "comment");
  assert.equal(kinds[1]["'\\n'"], "string");
});

test("every example problem is complete and distinct", () => {
  assert.deepEqual(problems.map((p) => p.label), ["A", "B", "C", "D", "E"]);
  for (const problem of problems) {
    assert.ok(problem.statement.length >= 3 && problem.constraints.length >= 1, problem.title);
    assert.equal(problem.samples.length, 2, problem.title);
    assert.ok(problem.runtime < problem.seconds * 1000 && problem.used < problem.memory, problem.title);
    assert.match(problem.code, /int main\(\)/);
  }
});
