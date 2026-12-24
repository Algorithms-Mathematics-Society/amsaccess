import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pageAfterSignIn, returnPath } from "../../src/lib/client/returnPath.ts";

// `next` on the sign-in page comes from the address bar, so anybody can write
// it. It may choose a page on this site and nothing else.
const HOME = "/org/dashboard";

test("a page on this site is returned to, with its query and fragment", () => {
  for (const next of [
    "/org/dashboard",
    "/org/contests/11111111-1111-4111-8111-111111111111?tab=people&q=a%2Fb#top",
    "/org/participants/asha%20rao",
    "/org/contests?back=//other.invalid",
  ])
    assert.equal(returnPath(next, HOME), next);
});

test("anything that would leave this site falls back", () => {
  for (const next of [
    null,
    "",
    "org/dashboard",
    "https://other.invalid/",
    "javascript:alert(1)",
    "//other.invalid",
    "///other.invalid",
    "/\\other.invalid",
    "\\\\other.invalid",
    "/\t/other.invalid",
    "/\n/other.invalid",
    " //other.invalid",
    "/.//other.invalid",
    "/org/..//other.invalid",
    "/%2e//other.invalid",
    "//",
  ]) {
    const path = returnPath(next, HOME);
    assert.equal(path, HOME, JSON.stringify(next));
  }
});

test("the tab of a contest, after #, is kept although the server never saw it", () => {
  const at = (search, hash = "") => pageAfterSignIn({ search, hash }, HOME);
  assert.equal(at("?next=%2Forg%2Fcontests%2Fa", "#people"), "/org/contests/a#people");
  assert.equal(at("?next=%2Forg%2Fcontests%2Fa%3Fq%3Dx"), "/org/contests/a?q=x");
  assert.equal(at("?next=%2Forg%2Fcontests%2Fa%23judging", "#people"), "/org/contests/a#judging");
  assert.equal(at("", "#people"), HOME);
  assert.equal(at("?next=%2F%2Fother.invalid", "#people"), HOME);
});

test("the sign-in page uses it for the return address", () => {
  const page = readFileSync(new URL("../../src/app/(org)/org/login/page.tsx", import.meta.url), "utf8");
  assert.match(page, /router\.push\(pageAfterSignIn\(window\.location, "\/org\/dashboard"\)\)/);
});
