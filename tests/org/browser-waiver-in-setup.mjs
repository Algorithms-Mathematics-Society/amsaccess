// Isolated production build only. Every API call is mocked; external origins blocked.
// A candidate stopped in setup has sent no device report yet. Staff must still be
// able to waive the check, from the live list, as the exam app promises.
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const pictures = process.env.PICTURE_DIR;
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
});
const contestUid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const now = new Date().toISOString();
const session = (name, extra = {}) => ({
  uid: name,
  user_uid: null,
  login_id: `${name.toLowerCase()}-long-readable-handle`,
  display_name: name,
  status: "active",
  started_at: now,
  last_seen_at: now,
  device_fingerprint: `${name.toLowerCase()}-0f1e-4d2c-8b3a-full-fingerprint`,
  violation_count: 0,
  resume_count: 0,
  idle_seconds: 20,
  resume_pending: false,
  has_entry_photo: false,
  has_exit_photo: false,
  entry_photo_at: null,
  exit_photo_at: null,
  ...extra,
});
const sessions = [
  session("Waiting", { status: "pending", started_at: null }),
  session("Late"),
  session("Writing", { has_entry_photo: true, entry_photo_at: now }),
  session("Permitted"),
  session("Reported", { status: "pending", started_at: null }),
  session("Nodevice", { status: "pending", device_fingerprint: "" }),
  session("Finished", { status: "submitted" }),
];
const report = (name, extra) => ({
  uid: `report-${name}`,
  device_fingerprint: sessions.find((row) => row.uid === name)
    .device_fingerprint,
  os_name: "windows",
  app_version: "6.3.0",
  display_name: name,
  created_at: now,
  ...extra,
});
const reports = [
  report("Permitted", { passed: true, failed_checks: [] }),
  report("Reported", { passed: false, failed_checks: ["camera"] }),
];

/** Opens the invigilation tab at `width` and hands over the live list. */
async function open(width, touch, check) {
  const context = await browser.newContext({
    viewport: { width, height: 1000 },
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
  page.setDefaultTimeout(10_000);
  const errors = [];
  const writes = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const ok = (data) =>
      route
        .fulfill({
          contentType: "application/json",
          body: JSON.stringify(data),
        })
        .catch(() => {});
    if (url.pathname === "/api/auth/me")
      return ok({ role: "admin", uid: "99999999-9999-4999-8999-999999999999" });
    if (url.pathname === `/api/org/contests/${contestUid}`)
      return ok({
        uid: contestUid,
        title: "Setup contest",
        status: "running",
        starts_at: new Date(Date.now() - 600_000).toISOString(),
        ends_at: new Date(Date.now() + 6_000_000).toISOString(),
        is_practice: false,
        invite_code: null,
        problems: [],
        frozen: false,
      });
    if (url.pathname.endsWith("/submissions/summary"))
      return ok({ total: 0, pending: 0, verdicts: {} });
    if (url.pathname === "/api/org/support")
      return ok({ items: [], has_more: false, next_cursor: null });
    if (url.pathname.includes("/invigilation/photo/"))
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      });
    if (url.pathname.endsWith("/invigilation")) {
      if (request.method() === "POST") {
        writes.push({ query: url.search, body: request.postDataJSON() });
        return ok({});
      }
      const view = url.searchParams.get("view");
      return ok(
        view === "sessions" ? sessions : view === "readiness" ? reports : [],
      );
    }
    throw new Error("Unexpected API " + url.pathname);
  });
  try {
    await page.goto(`${base}/org/contests/${contestUid}#invigilation`);
    const room = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: /^Live sessions/ }) });
    await room.getByText("Waiting", { exact: true }).waitFor();
    // The report arrives by itself; from then on the page knows everybody.
    await page
      .getByRole("heading", { name: "Entry-gate reports" })
      .locator("xpath=..")
      .getByRole("button", { name: "Waive…", exact: true })
      .waitFor();
    const row = (name) =>
      room
        .locator("tbody tr, li")
        .filter({ has: page.getByText(name, { exact: true }) });
    await check({ page, room, row, writes });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const waive = (within) =>
  within.getByRole("button", { name: "Waive…", exact: true });
// Not the full page: taking that resizes the window, which closes an open form.
const picture = async (page, target, name) => {
  if (!pictures) return;
  await target.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${pictures}/${name}.png` });
};

try {
  for (const [width, touch] of [
    [1440, false],
    [1280, false],
    [390, true],
    [320, true],
  ]) {
    await open(width, touch, async ({ page, room, row, writes }) => {
      await waive(row("Waiting")).waitFor();
      assert.equal(await waive(row("Late")).count(), 1, "setup after the start");
      for (const name of [
        "Writing",
        "Permitted",
        "Reported",
        "Nodevice",
        "Finished",
      ])
        assert.equal(await waive(row(name)).count(), 0, name);
      assert.equal(await waive(room).count(), 2);
      await picture(page, row("Late"), `waiting-${width}`);

      await waive(row("Waiting")).click();
      const check = row("Waiting").getByLabel("Check to waive");
      assert.deepEqual(await check.locator("option").allTextContents(), [
        "camera",
        "second screen",
        "programs that must be closed",
      ]);
      const grant = row("Waiting").getByRole("button", {
        name: "Grant",
        exact: true,
      });
      assert.equal(await grant.isDisabled(), true, "a reason is needed");
      await picture(page, row("Late"), `waiting-open-${width}`);
      if (touch)
        for (const control of await row("Waiting")
          .locator("select, input, div > button:text-matches('Grant|Cancel')")
          .all())
          assert(
            (await control.boundingBox()).height >= 44,
            "44 px under a finger",
          );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `no sideways scrolling at ${width}`,
      );
      const table = page.getByRole("table", { name: "Live contest sessions" });
      if (!touch)
        assert(
          await table.evaluate(
            (el) => el.scrollWidth <= el.parentElement.clientWidth,
          ),
          `the table fits at ${width}`,
        );

      await check.selectOption("external_display");
      await row("Waiting")
        .getByLabel("Reason for waiver")
        .fill("Verified in person");
      await grant.click();
      await waive(row("Waiting")).waitFor();
      assert.deepEqual(writes, [
        {
          query: "?action=grant-override",
          body: {
            device_fingerprint: "waiting-0f1e-4d2c-8b3a-full-fingerprint",
            check_kind: "external_display",
            reason: "Verified in person",
            minutes: 120,
          },
        },
      ]);
      if (touch)
        assert((await waive(row("Late")).boundingBox()).height >= 44);
    });
    console.log(
      `PASS: ${width} px: a check of setup can be waived without a report, and nowhere else`,
    );
  }
} finally {
  await browser.close();
}
