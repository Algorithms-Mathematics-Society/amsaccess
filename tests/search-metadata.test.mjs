import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guideSearch } from "../src/lib/guide-search.ts";
import { useCases } from "../src/lib/use-cases.ts";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const staticPages = ["", "product/", "pricing/", "security/", "docs/", "changelog/", "contact/", "about/", "download/"].map((path) => {
  const source = read(`app/(marketing)/${path}page.tsx`);
  const [, title, description] = source.match(/title: (?:\{ absolute: )?"([^"]+)"(?: \})?,\n  description:\s*"([^"]+)"/);
  return { title, description };
});
const everything = [
  ...staticPages,
  ...Object.values(guideSearch),
  ...useCases.map((item) => ({ title: item.metaTitle, description: item.metaDescription })),
];

test("titles and descriptions are unique and fit in a search result", () => {
  for (const { title, description } of everything) {
    assert.ok(title.length >= 20 && title.length <= 62, `${title.length}: ${title}`);
    assert.doesNotMatch(title + description, /[\u2013\u2014]/, title);
    assert.ok(description.length >= 110 && description.length <= 160, `${description.length}: ${description}`);
  }
  assert.equal(new Set(everything.map((item) => item.title)).size, everything.length);
  assert.equal(new Set(everything.map((item) => item.description)).size, everything.length);
});

test("every guide has its own search title", () => {
  const slugs = [...read("app/(marketing)/docs/guides.ts").matchAll(/\bslug"?: "([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(Object.keys(guideSearch).sort(), slugs.sort());
});

test("the search icon is square and at least 48 pixels", () => {
  const png = readFileSync(new URL("../src/app/icon.png", import.meta.url));
  assert.equal(png.readUInt32BE(16), png.readUInt32BE(20));
  assert.ok(png.readUInt32BE(16) % 48 === 0);
});
