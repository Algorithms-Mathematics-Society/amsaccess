import assert from "node:assert/strict";
import test from "node:test";
import { readSitting } from "./invigilation-incidents.ts";
import { readPhotoTime, readVisits, stripParts } from "./invigilation-photos.ts";

const START = Date.parse("2026-12-20T04:00:00Z");
const iso = (seconds) => new Date(START + seconds * 1000).toISOString();
const shots = (...times) =>
  times.map((time) => (Array.isArray(time) ? { captured_at: iso(time[0]), kind: time[1] } : { captured_at: iso(time) }));
const every = (from, to) => Array.from({ length: Math.floor((to - from) / 120) + 1 }, (_, i) => from + i * 120);
/** [from, to, minutes] in seconds after the start. */
const short = (list) =>
  list.map(({ from, to, minutes }) => [(from - START) / 1000, to === null ? null : (to - START) / 1000, minutes]);
let next = 1;
const entry = (seconds, kind, fields) => ({
  uid: `f${next}`,
  kind,
  detail: `Sentence. [ams1 id=${(next++).toString(16).padStart(8, "0")} at=${iso(seconds)} ${Object.entries(fields).map(([key, value]) => `${key}=${value}`).join(" ")}]`,
  created_at: iso(seconds + 1),
  has_image: false,
});
const report = (seconds, run, of, final = "yes") =>
  entry(seconds, "check_coverage", { run, checks: `camera:${of}/${of},face:0/${of}`, final });
const read = (flags, photos, more = {}, now = null) => {
  const { photoGaps, away } = readSitting(
    { started_at: iso(0), ended_at: iso(7200), session_status: "submitted", session_uid: "s", flags, photos, ...more },
    now,
  );
  return { gaps: short(photoGaps), away: away.map((time, i) => [...short(away)[i], time.closed]) };
};

test("holes in the photos are found, also at both ends", () => {
  const photos = shots(600, 720, 840, 2000, 2120);
  const { gaps, away } = readPhotoTime({ photos, started_at: iso(0), ended_at: iso(3600) });
  assert.deepEqual(gaps.map((gap) => gap.minutes), [10, 19, 25]);
  assert.deepEqual(away, []);
  assert.deepEqual(readPhotoTime({ photos: [], started_at: iso(0), ended_at: null }).gaps, []);
});

test("a running exam without photos since an hour has a gap", () => {
  const running = { photos: shots(0, 120, 240), started_at: iso(0), ended_at: null, session_status: "active" };
  const now = START + 3_840_000;
  assert.deepEqual(readPhotoTime(running, now).gaps, [{ from: START + 240_000, to: null, minutes: 60 }]);
  assert.deepEqual(readPhotoTime(running, START + 300_000).gaps, []);
  // Over, but the server knows no end: nobody can say how long it lasted.
  assert.deepEqual(readPhotoTime({ ...running, session_status: "submitted" }, now).gaps, []);
  assert.equal(readSitting({ ...running, session_uid: "s" }, now).photoGaps.length, 1);
});

test("the time before the exam was opened and between two visits is no hole", () => {
  // The app ended by itself right after the start and came back 45 minutes
  // later for four minutes; the exam was opened once more after 79 minutes.
  // The photos carry the server's numbers, the later visit has the lower ones.
  const { gaps, away } = read(
    [report(2940, "bbbbbb", 237), report(7900, "cccccc", 200)],
    shots([7720, "entry"], 7840, 2830, [2941, "exit"]),
    { ended_at: iso(7902) },
  );
  assert.deepEqual(gaps, []);
  assert.deepEqual(away, [
    [0, 2703, 45, false],
    [2940, 7700, 79, true],
  ]);
});

test("a hole inside a visit still counts, beside the time between the visits", () => {
  const { gaps, away } = read(
    [report(1800, "bbbbbb", 1800), report(7200, "cccccc", 3600)],
    shots(...every(0, 600), ...every(4800, 7200)),
  );
  // Nothing from 10 minutes to the end of the first visit, and the first 20 of the second.
  assert.deepEqual(gaps, [[600, 1800, 20], [3600, 4800, 20]]);
  assert.deepEqual(away, [[1800, 3600, 30, true]]);
});

test("two visits in one start of the app are told apart by the growing total", () => {
  const { gaps, away } = read(
    [report(120, "aaaaaa", 120, "no"), report(1800, "aaaaaa", 1800), report(7200, "aaaaaa", 5400)],
    shots(...every(0, 1800), ...every(3600, 7200)),
  );
  assert.deepEqual([gaps, away], [[], [[1800, 3600, 30, true]]]);
});

test("an app that went silent is said to be silent, from its last sign on", () => {
  const { gaps, away } = read(
    [report(120, "aaaaaa", 120, "no"), entry(1500, "focus_loss", { run: "aaaaaa", state: "single" }), report(7200, "bbbbbb", 3600)],
    shots(...every(0, 480), ...every(3600, 7200)),
  );
  assert.deepEqual(gaps, [[480, 1500, 17]]);
  assert.deepEqual(away, [[1500, 3600, 35, false]]);
});

test("an older app says when the exam was left only with its last photo", () => {
  const left = read([], shots([5, "entry"], ...every(120, 1200), [1300, "exit"], [5000, "entry"], ...every(5120, 7200)));
  assert.deepEqual(left, { gaps: [], away: [[1300, 5000, 62, true]] });
  // Without that photo nobody knows whether the exam was open.
  const unknown = read([], shots([5, "entry"], ...every(120, 1200), [5000, "entry"], ...every(5120, 7200)));
  assert.deepEqual(unknown, { gaps: [[1200, 5000, 63]], away: [] });
  // A first photo that is late says nothing about when the exam was opened.
  assert.deepEqual(read([], shots([1200, "entry"], ...every(1320, 7200))).gaps, [[0, 1200, 20]]);
});

test("nobody is missing from an exam that is closed while its session is open", () => {
  const { gaps, away } = read(
    [report(1800, "aaaaaa", 1800)],
    shots(...every(0, 1800)),
    { ended_at: null, session_status: "active" },
    START + 7_200_000,
  );
  assert.deepEqual(gaps, []);
  assert.deepEqual(away, [[1800, null, 90, true]]);
});

test("a photo that arrives just after the exam was left opens nothing", () => {
  const { gaps, away } = read(
    [report(1800, "aaaaaa", 1800), report(7200, "bbbbbb", 3600)],
    shots(...every(0, 1800).slice(0, -1), 1803, ...every(3600, 7200)),
  );
  assert.deepEqual([gaps, away], [[], [[1800, 3600, 30, true]]]);
});

test("the same report twice changes nothing, whatever the order", () => {
  const once = [{ run: "a", at: START + 900_000, of: 900, final: true }];
  assert.deepEqual(readVisits(once, []), [{ from: START, to: START + 900_000, closed: true }]);
  assert.equal(readVisits([...once, ...once], []).filter(({ from, to }) => to > from).length, 1);
  assert.deepEqual(readVisits([], [{ run: "a", at: 1 }]), []);
});

test("every hole of the record stands in the strip, also before the first and after the last photo", () => {
  // Photos from minute 20 to 60 and from 80 to 100 of a two hour exam.
  const photos = shots(...every(1200, 3600), ...every(4800, 6000));
  const { gaps } = read([], photos);
  assert.deepEqual(gaps, [[0, 1200, 20], [3600, 4800, 20], [6000, 7200, 20]]);
  const holes = gaps.map(([, to]) => ({ to: START + to * 1000 }));
  const kinds = (list) =>
    stripParts(photos, list).map(({ photo, hole }) =>
      photo ? (Date.parse(photo.captured_at) - START) / 1000 : hole,
    );
  assert.deepEqual(kinds(holes), [
    holes[0], ...every(1200, 3600), holes[1], ...every(4800, 6000), holes[2],
  ]);
  // Still running: the last hole has no end yet.
  const open = { to: null };
  assert.deepEqual(kinds([open]).at(-1), open);
  assert.deepEqual(kinds([]), [...every(1200, 3600), ...every(4800, 6000)]);
});
