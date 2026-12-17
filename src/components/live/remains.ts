import type { InkField } from "@/lib/ink-spread";

type Box = { x: number; y: number; width: number; height: number };
type Point = [number, number];

const CELL = 13;

/** The part of a piece the ink has not reached yet, as a CSS clip path. */
export class Remains {
  private box: Box;
  private columns: number;
  private rows: number;
  private at: Float32Array;
  private first = Infinity;
  private last = -Infinity;
  private now = "";

  constructor(field: InkField, box: Box, scene: { width: number; height: number }) {
    this.box = box;
    this.columns = Math.max(1, Math.ceil(box.width / CELL));
    this.rows = Math.max(1, Math.ceil(box.height / CELL));
    this.at = new Float32Array((this.columns + 1) * (this.rows + 1));
    for (let j = 0; j <= this.rows; j++)
      for (let i = 0; i <= this.columns; i++) {
        const u = (box.x + (i / this.columns) * box.width) / scene.width, v = (box.y + (j / this.rows) * box.height) / scene.height;
        const x = Math.min(field.width - 1, Math.max(0, Math.round(u * field.width - 0.5)));
        const y = Math.min(field.height - 1, Math.max(0, Math.round(v * field.height - 0.5)));
        const value = field.arrival[y * field.width + x];
        this.at[j * (this.columns + 1) + i] = value;
        this.first = Math.min(this.first, value);
        this.last = Math.max(this.last, value);
      }
  }

  /** Null when nothing changed since the last call. */
  after(front: number): string | null {
    const next = front <= this.first ? "none" : front >= this.last ? "inset(100%)" : this.trace(front);
    if (next === this.now) return null;
    this.now = next;
    return next;
  }

  private trace(front: number): string {
    const { columns, rows, at, box } = this;
    const w = box.width / columns, h = box.height / rows, stride = columns + 1;
    // Neighbouring shapes overlap a little, so no hairline shows between them.
    const lap = 0.6;
    let path = "";
    for (let j = 0; j < rows; j++) {
      let from = -1;
      const close = (to: number) => {
        if (from < 0) return;
        path += `M${(from * w - lap).toFixed(1)} ${(j * h - lap).toFixed(1)}H${(to * w + lap).toFixed(1)}V${((j + 1) * h + lap).toFixed(1)}H${(from * w - lap).toFixed(1)}Z`;
        from = -1;
      };
      for (let i = 0; i < columns; i++) {
        const k = j * stride + i;
        const corners = [at[k], at[k + 1], at[k + stride + 1], at[k + stride]];
        const dry = corners.map((value) => value > front);
        if (dry.every(Boolean)) {
          if (from < 0) from = i;
          continue;
        }
        close(i);
        if (!dry.some(Boolean)) continue;
        const spots: Point[] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        const shape: Point[] = [];
        for (let c = 0; c < 4; c++) {
          const d = (c + 1) % 4;
          if (dry[c]) shape.push(spots[c]);
          if (dry[c] !== dry[d]) {
            const t = (front - corners[c]) / (corners[d] - corners[c]);
            shape.push([spots[c][0] + (spots[d][0] - spots[c][0]) * t, spots[c][1] + (spots[d][1] - spots[c][1]) * t]);
          }
        }
        path += `M${shape.map(([x, y]) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`).join("L")}Z`;
      }
      close(columns);
    }
    return path ? `path("${path}")` : "inset(100%)";
  }
}
