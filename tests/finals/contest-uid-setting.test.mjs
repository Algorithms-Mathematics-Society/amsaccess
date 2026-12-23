import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

// The finals contest uid goes into an ams-api path, and lib/server/amsApi.ts
// refuses a path with a blank or a line break in it. A setting pasted with one
// must not close the desk.
const UID = "11111111-2222-4333-8444-555555555555";
const source = ts.transpileModule(
  readFileSync(new URL("../../src/lib/server/finalsDesk.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
function uid(env) {
  const context = { exports: {}, Buffer, process: { env }, require: () => ({}) };
  vm.runInNewContext(source, context);
  return context.exports.finalsContestUid();
}

test("a contest uid pasted with blanks around it still names the contest", () => {
  for (const value of [UID, `${UID}\n`, `${UID}\r\n`, ` ${UID} `, `\t${UID}`])
    assert.equal(uid({ FINALS_CONTEST_UID: value }), UID, JSON.stringify(value));
});

test("a blank contest uid is the unset case", () => {
  const unset = uid({});
  assert.match(unset, /^[0-9a-f-]{36}$/);
  for (const value of ["", " ", "\n"]) assert.equal(uid({ FINALS_CONTEST_UID: value }), unset);
});
