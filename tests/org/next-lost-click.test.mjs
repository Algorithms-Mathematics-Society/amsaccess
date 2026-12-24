import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Next brings its own React. In the one of Next 15.5 a page that finished
// loading while it was being drawn was sometimes never shown: the click on a
// menu link did nothing until the second one. React fixed it in
// https://github.com/facebook/react/pull/36134, and patches/ holds that fix.
// Next versions that bring a newer React pass this without the patch, which
// can be removed then.
const require = createRequire(import.meta.url);

for (const build of ["client.production", "client.development"])
  test(`the React inside Next remembers a page that arrives while drawing (${build})`, () => {
    const source = readFileSync(
      require.resolve(`next/dist/compiled/react-dom/cjs/react-dom-${build}.js`),
      "utf8",
    );
    const start = source.indexOf("function pingSuspendedRoot(");
    assert.ok(start > 0);
    const ping = source.slice(start, source.indexOf("function retryTimedOutBoundary(", start));
    assert.equal(ping.split("workInProgressRootPingedLanes |= pingedLanes").length - 1, 2);
  });
