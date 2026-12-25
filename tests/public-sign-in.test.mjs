import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const src = new URL("../src/", import.meta.url);
const under = (dir) =>
  readdirSync(new URL(dir, src), { recursive: true })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => dir + name);

test("no public page links to the staff sign-in page", () => {
  const files = [
    ...under("app/(marketing)/"),
    "components/MarketingHeader.tsx",
    "components/MarketingFooter.tsx",
    "lib/product-links.ts",
  ];
  assert.ok(files.length > 15);
  for (const file of files) {
    const text = readFileSync(new URL(file, src), "utf8");
    assert.doesNotMatch(text, /organizer sign[ -]in|["'`/]org\/login/i, file);
  }
});
