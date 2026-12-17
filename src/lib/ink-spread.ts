// Arrival-time field for an ink stain spreading across a picture. Pure, so it
// can be tested: each cell holds the moment (0 to 1) when the ink reaches it.

export type InkField = { width: number; height: number; arrival: Float32Array };

/** How far the solid ink runs ahead of the picture that develops inside it. */
export const INK_LEAD = 0.16;
/** Width of the wet edge, in the same unit as arrival time. */
export const INK_EDGE = 0.014;

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = hash(ix, iy, seed) * (1 - sx) + hash(ix + 1, iy, seed) * sx;
  const low = hash(ix, iy + 1, seed) * (1 - sx) + hash(ix + 1, iy + 1, seed) * sx;
  return top * (1 - sy) + low * sy;
}

/** `originX` and `originY` are fractions of the picture, where the drop lands. */
export function inkField(width: number, height: number, originX: number, originY: number, seed = 7): InkField {
  const arrival = new Float32Array(width * height);
  const ox = originX * width, oy = originY * height;
  const reach = Math.hypot(Math.max(ox, width - ox), Math.max(oy, height - oy));
  const at = (x: number, y: number) => {
    const distance = Math.hypot(x - ox, y - oy) / reach;
    const u = (x / width) * 8, v = (y / width) * 8;
    // Broad tongues, then capillary detail along their edges, as ink runs in paper.
    const ripple = noise(u * 0.8, v * 0.8, seed) * 0.5 + noise(u * 2.1, v * 2.1, seed + 1) * 0.26 +
      noise(u * 5.3, v * 5.3, seed + 2) * 0.15 + noise(u * 13, v * 13, seed + 3) * 0.09;
    // The edge starts round and grows more uneven as the stain travels.
    return distance + (ripple - 0.5) * 0.42 * Math.min(1, distance * 2.2);
  };
  let max = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) arrival[y * width + x] = at(x, y);

  // Droplets that land just ahead of the front and are then swallowed by it.
  for (let i = 0; i < 18; i++) {
    const cx = hash(i, 11, seed) * width, cy = hash(i, 23, seed) * height;
    const radius = (0.008 + hash(i, 37, seed) ** 2 * 0.026) * width;
    const lands = at(cx, cy) - 0.1 - hash(i, 41, seed) * 0.08;
    if (lands < 0.12) continue;
    // A steep slope outside the drop keeps its outline round when scaled up.
    const skirt = radius * 1.6 + 2;
    for (let y = Math.max(0, Math.floor(cy - skirt)); y <= Math.min(height - 1, cy + skirt); y++)
      for (let x = Math.max(0, Math.floor(cx - skirt)); x <= Math.min(width - 1, cx + skirt); x++) {
        const d = Math.hypot(x - cx, y - cy) / radius;
        const k = y * width + x;
        arrival[k] = Math.min(arrival[k], lands + d * 0.05 + Math.max(0, d - 1) * 0.5);
      }
  }
  for (const value of arrival) if (value > max) max = value;
  for (let k = 0; k < arrival.length; k++) arrival[k] = Math.max(0, arrival[k] / max);
  return { width, height, arrival };
}
