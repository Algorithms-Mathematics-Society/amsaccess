import test from "node:test";
import assert from "node:assert/strict";
import { inkField } from "../src/lib/ink-spread.ts";

const W = 64, H = 40;

for (const [x, y] of [[0.5, 0.97], [0.03, 0.97], [0.32, 0.42], [1, 0]]) {
  test(`ink from ${x},${y} reaches every point, by the end of the spread`, () => {
    const { arrival } = inkField(W, H, x, y);
    assert.equal(arrival.length, W * H);
    // Anything above 1 would leave a hole in the revealed picture.
    assert.ok(arrival.every((t) => t >= 0 && t <= 1));
    assert.ok(Math.max(...arrival) > 0.99, "the whole duration is used");
  });
}

test("ink starts where it was dropped and reaches the far corner last", () => {
  const { arrival } = inkField(W, H, 0.03, 0.97);
  const near = arrival[(H - 2) * W + 2], far = arrival[W - 1];
  assert.ok(near < 0.1, `near ${near}`);
  assert.ok(far > 0.6, `far ${far}`);
});

test("the same drop always makes the same stain", () => {
  assert.deepEqual(inkField(W, H, 0.5, 0.9).arrival, inkField(W, H, 0.5, 0.9).arrival);
});
