// A cell from outside must open as text in Excel, and a password as it is.
import assert from "node:assert/strict";
import test from "node:test";
import { readSource, sources } from "../helpers/app.mjs";
import { csvCell } from "../../src/lib/csv.ts";
import { credentialsCsv } from "../../src/lib/credentialsCsv.ts";
import { rosterCsv } from "../../src/lib/client/rosterViews.ts";
import { importErrorsCsv } from "../../src/lib/studentImport.ts";
import { studentsCsv } from "../../src/lib/studentsDirectory.ts";

const FORMULAS = ["=1+1", "+1", "-1", "@SUM(A1)", " =1+1", "\t=1+1", "\r=1", "\n=1", "\tx"];

test("a cell that a spreadsheet would run is kept as text", () => {
  for (const formula of FORMULAS) assert.equal(csvCell(formula), `"'${formula}"`);
  for (const plain of ["Asha", "a=b", "1-2", "", "O'Neil"])
    assert.equal(csvCell(plain), `"${plain}"`);
  assert.equal(csvCell('say "hi", twice'), '"say ""hi"", twice"');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell(2027), '"2027"');
});

test("the credentials file guards the name and nothing somebody types", () => {
  const row = (extra) => ({ login_id: "login", password: "pw", display_name: "Asha", user_uid: "u", ...extra });
  for (const formula of FORMULAS) {
    assert.equal(
      credentialsCsv([row({ display_name: formula })]),
      `login_id,password,display_name\n"login","pw","'${formula}"`,
    );
    assert.equal(
      credentialsCsv([row({ login_id: formula, password: formula })]),
      `login_id,password,display_name\n"${formula}","${formula}","Asha"`,
    );
  }
  assert.match(credentialsCsv([row({ password: 'a"b' })]), /"a""b"/);
});

test("every other file of the website guards its cells the same way", () => {
  for (const formula of FORMULAS) {
    const guarded = `"'${formula}"`;
    assert(
      rosterCsv([
        { login_id: "l", display_name: formula, email: "", college: "", revoked: false, last_login_at: null, mail_status: "" },
      ]).includes(guarded),
    );
    assert(importErrorsCsv([{ line: 1, field: "name", message: formula }]).includes(guarded));
    assert(studentsCsv([{ uid: "u", display_name: formula }]).includes(guarded));
  }
});

test("no file quotes CSV cells by itself", () => {
  const own = sources("").filter(
    (file) => /replace(?:All)?\((?:\/"\/g|'"'), ?'""'\)/.test(readSource(file)),
  );
  assert.deepEqual(own, ["lib/csv.ts"]);
});
