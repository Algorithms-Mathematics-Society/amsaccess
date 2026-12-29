// Production build, mocked API only. The gray shapes of a contest page stand
// where the real tabs will be, so nothing jumps when the contest arrives.
import assert from "node:assert/strict";
import { recordPageErrors } from "./page-errors.mjs";

const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.BROWSER_ENGINE || "chromium";
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const browser = await playwright[engine].launch({
  headless: true,
  ...(engine === "chromium"
    ? {
        args: ["--no-sandbox"],
        executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
      }
    : {}),
});

/** Where the tabs start and end while loading and after it, in page pixels. */
async function measure(width, locale, touch) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    locale,
    timezoneId: "Asia/Kolkata",
    hasTouch: touch,
    isMobile: touch,
  });
  await context.addCookies([
    {
      name: "ams_session",
      value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`,
      url: base,
    },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  recordPageErrors(page, errors);
  const held = Promise.withResolvers();
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const reply = (data) =>
      route
        .fulfill({ contentType: "application/json", body: JSON.stringify(data) })
        .catch(() => {});
    if (path === "/api/auth/me") return reply({ role: "admin" });
    if (path === "/api/org/contests/c") {
      await held.promise;
      return reply({
        uid: "c",
        title: "Winter Round",
        status: "scheduled",
        starts_at: "2027-01-15T04:30:00Z",
        ends_at: "2027-01-15T07:30:00Z",
        invite_code: "ABCD2345",
        is_practice: false,
        frozen: false,
        problems: [],
      });
    }
    if (path.endsWith("/submissions/summary")) return reply({ total: 0, pending: 0, verdicts: {} });
    return reply([]);
  });
  const box = (locator) =>
    locator.evaluate((node) => {
      const { top, bottom } = node.getBoundingClientRect();
      return { top: top + scrollY, bottom: bottom + scrollY };
    });
  try {
    await page.goto(`${base}/org/contests/c`);
    const shapes = page.locator("[data-loading-tabs]");
    await page.getByText("Loading contest", { exact: true }).waitFor({ state: "attached" });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await shapes.count(), 1);
    assert.equal(await page.locator('[aria-busy="true"]').filter({ has: shapes }).count(), 1);
    const before = await box(shapes);
    if (process.env.SHOTS)
      await page.screenshot({ path: `${process.env.SHOTS}/loading-${engine}-${locale}-${width}${touch ? "-touch" : ""}.png` });
    held.resolve();
    const tabs = page.getByRole("tablist", { name: "Contest sections" });
    await tabs.waitFor();
    const after = await box(tabs);
    if (process.env.SHOTS)
      await page.screenshot({ path: `${process.env.SHOTS}/loaded-${engine}-${locale}-${width}${touch ? "-touch" : ""}.png` });
    assert.deepEqual(errors, []);
    return { top: after.top - before.top, bottom: after.bottom - before.bottom };
  } finally {
    held.resolve();
    await context.close();
  }
}

try {
  // Two ways to write a date: the longer one needs a second line on a phone.
  for (const locale of ["en-US", "en-GB"])
    for (const width of [1440, 768, 390])
      // Buttons are taller under a finger.
      for (const touch of [false, true]) {
        const moved = await measure(width, locale, touch);
        const text = `${engine} ${locale} ${width} px${touch ? " touch" : ""}: tabs move ${moved.top.toFixed(1)} px, their lower edge ${moved.bottom.toFixed(1)} px`;
        console.log(text);
        assert(Math.abs(moved.top) <= 4 && Math.abs(moved.bottom) <= 4, text);
      }
  // A page opened by its address: the server's shapes stand where the page's own
  // scripts will put them.
  for (const width of [1440, 768, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: "en-IN" });
    await context.addCookies([
      { name: "ams_session", value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`, url: base },
    ]);
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.tops = [];
      const look = () => {
        const top = document.querySelector("[data-loading-tabs]")?.getBoundingClientRect().top;
        if (top && window.tops.at(-1) !== top) window.tops.push(top);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.route(/_next\/static\/chunks\/.*\.js/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      await route.continue().catch(() => {});
    });
    await page.route("**/api/**", (route) =>
      route.request().url().endsWith("/api/auth/me")
        ? route.fulfill({ contentType: "application/json", body: '{"role":"admin"}' })
        : undefined,
    );
    await page.goto(`${base}/org/contests/c`, { waitUntil: "load" });
    await page.waitForTimeout(1500);
    const tops = await page.evaluate(() => window.tops);
    const text = `${engine} ${width} px: the shapes stand at ${tops.map((top) => top.toFixed(1)).join(", ")} px while the page starts`;
    console.log(text);
    assert(tops.length > 0 && Math.max(...tops) - Math.min(...tops) <= 4, text);
    await context.close();
  }
  console.log("PASS contest loading: the tabs keep their place");
} finally {
  await browser.close();
}
