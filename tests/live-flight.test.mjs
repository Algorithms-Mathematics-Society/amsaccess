import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BOXES, EYE, FLIGHTS, LIMIT, pose, TILT } from "../src/components/live/flight.ts";

const css = readFileSync(new URL("../src/components/live/LiveWorkspace.module.css", import.meta.url), "utf8");

/** The rectangle a viewer sees around a piece, with its lean and the tilt of the whole scene. */
function seen(id, motion, tilted = false) {
  const box = BOXES[id];
  const { x, y, z, rx, ry } = pose(FLIGHTS[id], motion);
  const [a, b] = [(rx * Math.PI) / 180, (ry * Math.PI) / 180];
  const cx = box.left + box.width / 2 + x, cy = box.top + box.height / 2 + y;
  const xs = [], ys = [];
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const u = (i * box.width) / 2, v = (j * box.height) / 2;
    // rotateX(a) rotateY(b): the point turns around Y first, then around X.
    const depth = -u * Math.sin(b);
    const px = cx + u * Math.cos(b);
    const py = cy + v * Math.cos(a) - depth * Math.sin(a);
    // The scene turns the same way, around its own centre.
    const [ta, tb] = tilted ? [(-motion.py * TILT.x * Math.PI) / 180, (motion.px * TILT.y * Math.PI) / 180] : [0, 0];
    const sx = px - 580, sy = py - 362.5, sz = z + v * Math.sin(a) + depth * Math.cos(a);
    const deep = sz * Math.cos(tb) - sx * Math.sin(tb);
    const fx = 580 + sx * Math.cos(tb) + sz * Math.sin(tb);
    const fy = 362.5 + sy * Math.cos(ta) - deep * Math.sin(ta);
    const scale = EYE.distance / (EYE.distance - sy * Math.sin(ta) - deep * Math.cos(ta));
    xs.push(EYE.x + (fx - EYE.x) * scale);
    ys.push(EYE.y + (fy - EYE.y) * scale);
  }
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

function* motions() {
  for (let time = 0; time < 240; time += 0.9)
    for (const px of [-1, 0, 1]) for (const py of [-1, 0, 1]) yield { time, px, py, air: 1, held: 0, kick: 0 };
}

test("the pieces start from the places drawn in the stylesheet", () => {
  for (const [id, box] of Object.entries(BOXES)) {
    const rule = css.match(new RegExp(`^\\.${id} \\{ (top:.*) \\}$`, "m"))?.[1] ?? "";
    const read = (name) => Number(rule.match(new RegExp(`${name}: (\\d+)`))?.[1]);
    assert.deepEqual({ left: read("left"), top: read("top"), width: read("width"), height: read("height") }, box, id);
  }
  assert.ok(css.includes(`perspective: calc(${EYE.distance}px * var(--fit))`) && css.includes(`56px + ${EYE.y}px * var(--fit)`));
});

test("no piece ever leaves the frame", () => {
  const edge = 0.9; // the bars' own slight rise and fall
  for (const motion of motions()) for (const id of Object.keys(BOXES)) {
    const box = seen(id, motion);
    assert.ok(box.left >= LIMIT.left - 0.01 && box.right <= LIMIT.left + LIMIT.width + 0.01, `${id} sideways at ${motion.time}`);
    assert.ok(box.top >= LIMIT.top - edge && box.bottom <= LIMIT.top + LIMIT.height + edge, `${id} up or down at ${motion.time}`);
  }
});

test("neighbours never touch, even when one is held forward", () => {
  const ids = Object.keys(BOXES);
  for (const motion of motions()) for (const held of [null, ...ids]) {
    const boxes = ids.map((id) => seen(id, { ...motion, held: id === held ? 1.03 : 0 }, true));
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b, k) => {
      const apart = Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
      assert.ok(apart > 2, `${ids[i]} and ${ids[i + 1 + k]} are ${apart.toFixed(1)}px apart`);
    }));
  }
});

test("the bars are the longest pieces and move the least", () => {
  for (const id of ["bar", "status"]) {
    const box = seen(id, { time: 3, px: 1, py: 1, air: 1, held: 0, kick: 0 });
    assert.ok(Math.abs(box.right - box.left - LIMIT.width) < 0.01);
    for (const other of ["rail", "camera", "statement", "editor", "results"])
      assert.ok(FLIGHTS[id].roamY < FLIGHTS[other].roamY / 3 && FLIGHTS[id].roamX < FLIGHTS[other].roamX);
  }
});

test("a closed window sits exactly in place", () => {
  for (const flight of Object.values(FLIGHTS)) {
    const still = pose(flight, { time: 5, px: 1, py: -1, air: 0, held: 1, kick: -20 });
    for (const value of Object.values(still)) assert.ok(value === 0);
  }
});
