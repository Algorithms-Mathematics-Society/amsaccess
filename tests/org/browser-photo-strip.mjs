// Isolated production build only. Every API call is mocked; external origins blocked.
// The photo strip draws every hole, and a record that could not be read again says so.
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
});
await context.addCookies([
  {
    name: "ams_session",
    value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`,
    url: base,
  },
]);
const page = await context.newPage();
await page.clock.install();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const student = "44444444-4444-4444-8444-444444444444";
const at = (minutes) =>
  new Date(Date.parse("2026-12-01T04:00:00Z") + minutes * 60_000).toISOString();
// Two hours. Photos from minute 20 to 40 and from 60 to 100.
const minutes = [20, 40, 60, 100].flatMap((from, i, all) =>
  i % 2 ? [] : Array.from({ length: (all[i + 1] - from) / 2 + 1 }, (_, n) => from + n * 2),
);
let fail = false;
await page.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  const p = url.pathname;
  if (url.origin !== base) return route.abort();
  if (!p.startsWith("/api/")) return route.continue();
  const answer = (data, status = 200) =>
    route
      .fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(data),
      })
      .catch(() => {});
  if (p === "/api/auth/me") return answer({ role: "admin", uid: "staff" });
  if (p === "/api/org/support") return answer({ items: [], has_more: false });
  if (p === "/api/org/contests" || p === "/api/org/problems") return answer([]);
  if (p === "/api/org/topics") return answer({ groups: [] });
  if (p.includes("/photo"))
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"/>',
    });
  if (p === `/api/org/students/${student}/invigilation`)
    return fail
      ? answer({ error: "The server is busy." }, 503)
      : answer([
          {
            contest_uid: "11111111-1111-4111-8111-111111111111",
            contest_title: "Sample round",
            starts_at: at(0),
            session_uid: "66666666-6666-4666-8666-666666666666",
            session_status: "submitted",
            started_at: at(0),
            ended_at: at(120),
            violation_count: 0,
            flags: [],
            photos: minutes.map((minute, i) => ({
              uid: `p${i}`,
              kind: "interval",
              sequence: i,
              captured_at: at(minute),
              available: true,
            })),
            incidents: [],
          },
        ]);
  if (p.endsWith("/profile"))
    return answer({
      uid: student, handle: "sample", display_name: "Sample Person",
      email: "sample@example.test", mailable: true, status: "active",
      college: "", branch: "", graduation_year: null, linkedin_url: "",
      github_url: "", has_resume_file: false, phone: "", location: "",
      external_ref: "", notes: "", created_at: at(0), contests_entered: 1,
      problems_solved: 0, submissions_total: 0, accepted_total: 0,
      contests: [], submissions: [], tags: [], verdicts: [], activity: [],
    });
  return answer({});
});
/** The strip from left to right: minutes for a hole, a dot for a photo. */
const strip = async () => {
  const items = await page
    .getByRole("img", { name: /^Candidate at/ })
    .first()
    .locator("xpath=ancestor::div[contains(@class,'overflow-x-auto')][1]")
    .locator("figure, div:has(> span:text-is('no frame'))")
    .evaluateAll((all) =>
      all.map((el) => (el.tagName === "FIGURE" ? "." : el.firstChild.textContent)),
    );
  return items.join("").replace(/\.+/g, " photos ").trim();
};
const note = page
  .getByRole("alert")
  .filter({ hasText: "Could not refresh this record" });
try {
  await page.goto(`${base}/org/participants/${student}`);
  await page.getByRole("heading", { name: "Sample round" }).waitFor();
  assert.equal(await strip(), "20m photos 20m photos 20m");
  console.log("PASS: holes before the first, between and after the last photo are drawn");

  assert.equal(await note.count(), 0);
  await page.getByRole("link", { name: "Problems", exact: true }).click();
  await page.waitForURL("**/org/problems");
  fail = true;
  await page.clock.fastForward(60_000);
  await page.goBack();
  await page.getByRole("heading", { name: "Sample round" }).waitFor();
  await note.getByText("The server is busy.", { exact: false }).waitFor();
  assert.equal(await strip(), "20m photos 20m photos 20m", "the old record stays");
  assert.deepEqual(errors, []);
  console.log("PASS: a failed refresh keeps the record and says that it may be old");
} finally {
  await browser.close();
}
