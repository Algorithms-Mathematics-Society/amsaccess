// Runs inside `pnpm test`, needs no build.
// New spacing and text sizes come from the scale. What is off the scale today is
// counted per file in spacing-scale.json and may only go down: UPDATE=1 records less.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = process.env.SITE_ROOT || fileURLToPath(new URL("..", import.meta.url));
const kept = fileURLToPath(new URL("./spacing-scale.json", import.meta.url));
const SPACE = new Set([0, 1, 2, 4, 8, 12, 16, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96]);
const TEXT = new Set([12, 13, 14, 15, 16, 18, 20, 24, 28, 32, 40, 50, 60]);
// Drawn or scaled pictures and generated files: their numbers belong to the drawing.
const SKIP = /orgTheme|fonts\.css|LiveWorkspace|LeaderboardPresent|globals\.css/;
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((f) => f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]);

export function offScale(css) {
  const found = [];
  for (const [, property, value] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(?<![-\w])((?:padding|margin|gap|row-gap|column-gap)(?:-[a-z]+)*|font-size)\s*:\s*([^;}]+)/g)) {
    const scale = property === "font-size" ? TEXT : SPACE;
    for (const [, n] of value.replace(/(calc|clamp|min|max)\(.*\)/g, "").matchAll(/(?<![\w.])-?(\d*\.?\d+)px/g)) if (!scale.has(+n)) found.push(`${property}: ${n}px`);
  }
  return found;
}

test("spacing and text sizes come from the scale", () => {
  const now = {}, seen = {};
  for (const path of files(join(root, "src"))) {
    const name = relative(root, path);
    if (SKIP.test(name)) continue;
    const text = /\.css$/.test(path) ? offScale(readFileSync(path, "utf8"))
      : /\.tsx$/.test(path) ? [...readFileSync(path, "utf8").matchAll(/(?<![\w-])(?:[pm][trblxy]?|gap(?:-[xy])?|space-[xy]|text)-\[[\d.]+(?:px|rem)\]/g)].map((m) => m[0]) : [];
    if (text.length) { now[name] = text.length; seen[name] = text; }
  }
  if (process.env.UPDATE || !existsSync(kept)) return writeFileSync(kept, JSON.stringify(now, null, 2) + "\n");
  const before = JSON.parse(readFileSync(kept, "utf8"));
  for (const [name, count] of Object.entries(now)) assert.ok(count <= (before[name] ?? 0), `${name}: ${count} values off the scale, ${before[name] ?? 0} allowed. Use a --spacing-* or --text-* token. Off the scale: ${[...new Set(seen[name])].join(", ")}`);
});
