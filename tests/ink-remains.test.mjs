import test from "node:test";
import assert from "node:assert/strict";
import { Remains } from "../src/components/live/remains.ts";

// Ink that runs evenly from left to right across a scene of 100 by 50.
const field = { width: 100, height: 50, arrival: Float32Array.from({ length: 5000 }, (_, k) => (k % 100) / 99) };
const whole = () => new Remains(field, { x: 0, y: 0, width: 100, height: 50 }, { width: 100, height: 50 });
const area = (path) => {
  let total = 0;
  for (const part of path.slice(6, -2).split("Z").filter(Boolean)) {
    const points = [];
    for (const [, op, args] of part.matchAll(/([MLHV])([^MLHV]*)/g)) {
      const [a, b] = args.trim().split(" ").map(Number), last = points.at(-1);
      points.push(op === "H" ? [a, last[1]] : op === "V" ? [last[0], a] : [a, b]);
    }
    total += Math.abs(points.reduce((sum, [x, y], i) => {
      const [nx, ny] = points[(i + 1) % points.length];
      return sum + x * ny - nx * y;
    }, 0)) / 2;
  }
  return total;
};

test("nothing is cut before the ink arrives and nothing is left after it", () => {
  assert.equal(whole().after(-1), "none");
  assert.equal(whole().after(2), "inset(100%)");
});

test("what remains shrinks steadily as the ink moves", () => {
  const remains = whole();
  const areas = [0.2, 0.5, 0.8].map((front) => area(remains.after(front)));
  for (const [i, expected] of [4000, 2500, 1000].entries())
    assert.ok(Math.abs(areas[i] - expected) < 500, `${areas[i]} near ${expected}`);
});

test("an unchanged cut is not written again", () => {
  const remains = whole();
  assert.ok(remains.after(0.5));
  assert.equal(remains.after(0.5), null);
});
