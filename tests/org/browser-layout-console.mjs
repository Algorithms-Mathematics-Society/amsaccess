// Layout of the organizer console, measured in the browser. Invented data only:
// every API read is answered here and every write is refused.
import assert from "node:assert/strict";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const now = Date.now();
const at = (minutes) => new Date(now + minutes * 60_000).toISOString();
const root = "/api/org/contests/a";
const problem = {
  uid: "p1", title: "Grid paths with a long name", slug: "grid-paths-with-a-long-name", visibility: "private",
  created_at: at(-9000), tags: [],
  versions: [{ uid: "v1", version: 1, time_limit_ms: 1000, memory_limit_mb: 256, notes: "", has_package: true, created_at: at(-9000) }],
};
const contest = {
  uid: "a", title: "Layout round", slug: "layout", description: "", visibility: "private", status: "running",
  starts_at: at(-30), ends_at: at(60), is_practice: false, invite_code: "CODE", problems: [], joined: false, frozen: false, verification_window_minutes: 0,
};
const student = {
  uid: "s1", username: "student-one", display_name: "Student One", email: "one@example.test", mailable: true,
  contests_entered: 1, problems_solved: 0, college: "", branch: "", contests: [],
};
const fleet = {
  workers: [], live: 0, stale: 0, running_jobs: 0, queued_jobs: 0, desired: 0, driver: "schedule", detail: "",
  override: null, state: null, upcoming: [], queue_waiting: 0, queue_inflight: 0, queue_error: "", ceiling: 40,
};
const answers = {
  "/api/auth/me": { uid: "u", role: "admin" },
  "/api/org/contests": [contest],
  "/api/org/problems": [problem],
  "/api/org/fleet": fleet,
  "/api/org/support": { items: [], has_more: false },
  "/api/org/students": [student],
  "/api/org/students/facets": { total: 1, colleges: [], branches: [], graduation_years: [] },
  [root]: contest,
  [`${root}/submissions/summary`]: { total: 0, pending: 0, verdicts: {} },
  [`${root}/scoreboard`]: { frozen: false, rows: [] },
  [`${root}/analytics`]: { problems: [] },
  [`${root}/announcements`]: { sitting: 0, announcements: [] },
};

const browser = await chromium.launch({
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
});
/** A console page that is signed in, with every read answered from above. */
async function newPage(options = {}) {
  const context = await browser.newContext({ reducedMotion: "reduce", ...options });
  await context.addCookies([{ name: "ams_session", value: `test.${Math.floor(now / 1000) + 3600}.test`, url: base }]);
  const page = await context.newPage();
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    assert.equal(route.request().method(), "GET", "a layout check never writes");
    return route.fulfill({ json: answers[url.pathname] ?? [] });
  });
  return page;
}
let page = await newPage();

const wrong = [];
async function open(path, ready) {
  await page.goto("about:blank");
  await page.goto(base + path);
  await ready().first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}
const screens = {
  "/org/dashboard": () => page.getByText(contest.title),
  "/org/contests": () => page.getByRole("link", { name: /Layout round/ }),
  "/org/problems": () => page.getByRole("heading", { name: problem.title }),
  "/org/participants": () => page.getByPlaceholder(/Search by name/),
  "/org/support": () => page.getByText("No open issues."),
  "/org/fleet": () => page.getByRole("heading", { name: "Judging" }),
  "/org/mails": () => page.getByRole("tab", { name: "Sends" }),
  "/org/contests/a#problems": () => page.getByRole("region", { name: "Live contest status" }),
};

/** The body of a page starts where its title starts. */
function edges() {
  const main = document.querySelector("#org-main"), title = main.querySelector("h1"), head = title.closest("header");
  const box = (e) => e.getBoundingClientRect();
  const below = [...main.querySelectorAll("h2,h3,p,span,button,input,select,label,[role=tablist]")]
    .filter((e) => !head?.contains(e) && e.checkVisibility() && box(e).width > 1 && box(e).top > box(title).bottom);
  const first = Math.min(...below.map((e) => box(e).left));
  return Math.abs(first - box(title).left) <= 1 ? "" : `the page starts at ${first.toFixed(1)} px, its title at ${box(title).left.toFixed(1)} px`;
}

/** A name may end in dots, but never before half of it can be read. */
function cutNames() {
  const cut = [...document.querySelectorAll("#org-main .truncate")]
    .find((e) => e.checkVisibility() && e.scrollWidth > 2 * e.clientWidth);
  return cut ? `"${cut.textContent.trim()}" has ${cut.clientWidth} px and needs ${cut.scrollWidth}` : "";
}

/** The compact canvas of a computer does not shrink words below 12 px. */
function smallWords() {
  const small = [...document.querySelectorAll("[data-org-theme] *")].filter((e) => e.checkVisibility() && parseFloat(getComputedStyle(e).fontSize) < 12
    && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  return small.length ? `${small.length} pieces of text are below 12 px, first "${small[0].textContent.trim().slice(0, 30)}"` : "";
}

/** On a phone a field, a choice and the main button are at least 44 px high. */
function lowControls() {
  const low = [...document.querySelectorAll("#org-main :is(select, input:not([type=checkbox],[type=radio],[type=file]), button.bg-slate-900.px-4.py-2)")]
    .find((e) => e.checkVisibility() && e.getBoundingClientRect().height < 43.5);
  return low ? `${low.tagName.toLowerCase()} "${(low.textContent || low.placeholder || "").trim().slice(0, 30)}" is ${low.getBoundingClientRect().height} px high` : "";
}

/** Under a finger a button is at least 44 px high. A day or a segment is part of a larger control.
 *  Measured without the scale of a panel that is closed or opening. */
function lowUnderFinger() {
  const low = [...document.querySelectorAll("#org-main :is(button, a.inline-flex)")].filter((e) => e.checkVisibility() && e.offsetHeight && e.offsetHeight < 44
    && !/calendar-day|segmented-control/.test(e.className));
  return low.map((e) => `"${(e.getAttribute("aria-label") || e.textContent).trim().slice(0, 30)}" is ${e.offsetHeight} px high under a finger`).join("; ");
}

try {
  for (const [path, ready] of Object.entries(screens)) {
    await open(path, ready);
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(60);
      const say = (text) => text && wrong.push(`${path} at ${width} px: ${text}`);
      say(await page.evaluate(edges));
      say(await page.evaluate(cutNames));
      if (width === 390) say(await page.evaluate(lowControls));
      if (width === 1440) say(await page.evaluate(smallWords));
    }
  }

  // The five labels of the live status stand on one line.
  await open("/org/contests/a#problems", screens["/org/contests/a#problems"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  const tops = await page.locator('section[aria-label="Live contest status"] > div').first()
    .evaluate((row) => [...row.children].map((cell) => Math.round(cell.firstElementChild.getBoundingClientRect().top)));
  assert.equal(tops.length, 5);
  if (new Set(tops).size > 1) wrong.push(`the labels of the live status start at ${tops.join(", ")} px`);

  // The canvas has the colour of the palette, not the blue one of Tailwind.
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("[data-org-theme]")).backgroundColor), "rgb(250, 250, 250)");

  page = await newPage({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  for (const [path, ready] of Object.entries(screens)) {
    await open(path, ready);
    const low = await page.evaluate(lowUnderFinger);
    if (low) wrong.push(`${path}: ${low}`);
  }

  assert.deepEqual(wrong, []);
  console.log("PASS: layout of the console at three widths");
} catch (error) {
  // A step that stops the check does not hide what was found before it.
  if (wrong.length) console.error(wrong.join("\n"));
  throw error;
} finally {
  await browser.close();
}
