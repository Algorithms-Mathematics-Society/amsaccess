import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

// The download page said "choose Run anyway" and the guide said never to pass a
// warning, so a candidate had no way to tell which one was meant.
test("the download page and the guide give one answer about the Windows warning", () => {
  for (const text of [read("lib/release-requirements.ts"), read("app/(marketing)/docs/guides.ts")]) {
    assert.match(text, /not code-signed, so SmartScreen may show “Windows protected your PC”/);
    assert.match(text, /SHA-256 first[^"]*More info and Run anyway/);
  }
});

test("every other block still means stop and ask", () => {
  const guide = read("app/(marketing)/docs/guides.ts");
  assert.match(guide, /Stop at any other block or security warning/);
  assert.match(guide, /matching checksum is not a reason to override those/);
  assert.match(guide, /If it does not match, do not run the file/);
});
