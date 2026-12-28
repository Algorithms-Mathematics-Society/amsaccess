// The black button of the console is MainButton. Buttons that still write its
// classes by hand are counted here, and the number may only go down.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const BY_HAND = 26;

test("no new black button is written by hand in the console", () => {
  const found = ["components/org", "app/(org)"].flatMap((folder) => {
    const root = fileURLToPath(new URL(`../../src/${folder}/`, import.meta.url));
    return readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".tsx") && !name.endsWith("MainButton.tsx"))
      .flatMap((name) => [...readFileSync(root + name, "utf8").matchAll(/className=(?:"|\{`)[^"`]*\bbg-slate-900\b[^"`]*\btext-white\b/g)].map(() => name));
  });
  assert.ok(found.length <= BY_HAND, `${found.length} black buttons by hand, ${BY_HAND} allowed. Use MainButton. Found in: ${[...new Set(found)].join(", ")}`);
  assert.equal(found.length, BY_HAND, `one less: set BY_HAND to ${found.length}`);
});
