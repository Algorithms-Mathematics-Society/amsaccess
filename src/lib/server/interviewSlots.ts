export type Lane = "A" | "B";
export type InterviewSlot = {
  id: string; // `${HHMM}-${lane}`
  lane: Lane;
  startISO: string; // ISO 8601 with offset
  dayLabel: string;
  timeLabel: string;
  batch: 1 | 2;
};

// Organizers can change the timezone offset here if needed.
export const INTERVIEW_TZ_OFFSET = "+05:30";

export const LANES: Lane[] = ["A", "B"];
const SLOT_MINUTES = 15;

// [local date, HH:MM, batch]. Batch 2 rolls past midnight into the next date.
const ROUNDS: [string, string, 1 | 2][] = [
  ...["20:00", "20:15", "20:30", "20:45"].map((t): [string, string, 1] => ["2026-12-06", t, 1]),
  ...["22:30", "22:45", "23:00", "23:15", "23:30", "23:45"].map((t): [string, string, 2] => ["2026-12-06", t, 2]),
  ...["00:00", "00:15", "00:30", "00:45", "01:00"].map((t): [string, string, 2] => ["2026-12-07", t, 2]),
];

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function clock(h: number, m: number): string {
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 || h === 24 ? "AM" : "PM"}`;
}

export function buildTimeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const end = h * 60 + m + SLOT_MINUTES;
  return `${clock(h, m)} – ${clock(Math.floor(end / 60) % 24, end % 60)}`;
}

function buildDayLabel(date: string): string {
  const [y, mo, d] = date.split("-").map(Number);
  // UTC arithmetic only: independent of the server's timezone.
  return `${DAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]} ${d} ${MONTHS[mo - 1]}`;
}

export const INTERVIEW_SLOTS: InterviewSlot[] = ROUNDS.flatMap(([date, hhmm, batch]) =>
  LANES.map((lane) => ({
    id: `${hhmm.replace(":", "")}-${lane}`,
    lane,
    startISO: `${date}T${hhmm}:00${INTERVIEW_TZ_OFFSET}`,
    dayLabel: buildDayLabel(date),
    timeLabel: buildTimeLabel(hhmm),
    batch,
  })),
);
