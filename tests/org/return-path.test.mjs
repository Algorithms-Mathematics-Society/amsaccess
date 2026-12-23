import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { returnPath } from "../../src/lib/client/returnPath.ts";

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

test("the sign-in page uses it for the return address", () => {
  const page = readFileSync(new URL("../../src/app/(org)/org/login/page.tsx", import.meta.url), "utf8");
  assert.match(page, /router\.push\(returnPath\(params\.get\("next"\), "\/org\/dashboard"\)\)/);
});
