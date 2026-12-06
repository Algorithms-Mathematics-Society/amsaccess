import { strict as assert } from "node:assert";
import { test } from "node:test";
import { INTERVIEW_SLOTS } from "./interviewSlots.ts";

test("30 slots: 8 in batch 1, 22 in batch 2", () => {
  assert.equal(INTERVIEW_SLOTS.length, 30);
  assert.equal(INTERVIEW_SLOTS.filter((s) => s.batch === 1).length, 8);
  assert.equal(INTERVIEW_SLOTS.filter((s) => s.batch === 2).length, 22);
});

test("15 unique ids per lane, ids are globally unique", () => {
  for (const lane of ["A", "B"]) {
    assert.equal(new Set(INTERVIEW_SLOTS.filter((s) => s.lane === lane).map((s) => s.id)).size, 15);
  }
  assert.equal(new Set(INTERVIEW_SLOTS.map((s) => s.id)).size, 30);
});

test("each label spans 15 minutes, including across midnight", () => {
  const span = (label) => {
    const [a, b] = label.split(" – ").map((t) => {
      const [, h, m, ap] = t.match(/(\d+):(\d+) (AM|PM)/);
      return ((Number(h) % 12) + (ap === "PM" ? 12 : 0)) * 60 + Number(m);
    });
    return (b - a + 1440) % 1440;
  };
  for (const s of INTERVIEW_SLOTS) assert.equal(span(s.timeLabel), 15, s.id);
  assert.equal(INTERVIEW_SLOTS.find((s) => s.id === "2345-A").timeLabel, "11:45 PM – 12:00 AM");
});

test("post-midnight slots land on the next day", () => {
  const s = INTERVIEW_SLOTS.find((x) => x.id === "0015-B");
  assert.equal(s.startISO, "2026-12-07T00:15:00+05:30");
  assert.equal(s.dayLabel, "Mon 7 Dec");
});
