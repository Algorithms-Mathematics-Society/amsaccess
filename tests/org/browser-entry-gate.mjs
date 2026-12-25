// Isolated production build only. Every API call is mocked; external origins blocked.
// The entry gate must say so when one of its lists failed or is not complete.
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
const contestUid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const report = (n, extra = {}) => ({
  uid: `report-${n}`,
  device_fingerprint: `device-${n}`,
  os_name: "windows",
  app_version: "6.1.0",
  passed: true,
  failed_checks: [],
  display_name: `Person ${n}`,
  created_at: new Date(Date.UTC(2026, 11, 1, 10) - n * 1_000).toISOString(),
  ...extra,
});
const reports = (count) => Array.from({ length: count }, (_, n) => report(n));

/** Opens the invigilation tab with `views[view](query)` answering each list. */
async function open(views, check) {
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
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const ok = (data, headers = {}) =>
      route
        .fulfill({
          contentType: "application/json",
          headers,
          body: JSON.stringify(data),
        })
        .catch(() => {});
    if (url.pathname === "/api/auth/me")
      return ok({ role: "admin", uid: "99999999-9999-4999-8999-999999999999" });
    if (url.pathname === `/api/org/contests/${contestUid}`)
      return ok({
        uid: contestUid,
        title: "Gate contest",
        status: "running",
        starts_at: "2026-01-01",
        ends_at: "2027-01-01",
        is_practice: false,
        invite_code: null,
        problems: [],
        frozen: false,
      });
    if (url.pathname.endsWith("/submissions/summary"))
      return ok({ total: 0, pending: 0, verdicts: {} });
    if (url.pathname === "/api/org/support")
      return ok({ items: [], has_more: false, next_cursor: null });
    if (url.pathname.endsWith("/invigilation")) {
      const view = views[url.searchParams.get("view")];
      if (!view) return ok([]);
      const answer = view(url.searchParams);
      if (answer === null)
        return route
          .fulfill({
            status: 503,
            contentType: "application/json",
            body: '{"error":"Unavailable"}',
          })
          .catch(() => {});
      return ok(
        answer.rows,
        answer.total === undefined
          ? {}
          : { "X-Total-Count": String(answer.total) },
      );
    }
    throw new Error("Unexpected API " + url.pathname);
  });
  try {
    await page.goto(`${base}/org/contests/${contestUid}#invigilation`);
    const inbox = page.getByRole("region", { name: "Issues waiting on staff" });
    const gateChip = inbox.getByRole("button", { name: /^Entry gate/ });
    await inbox.waitFor();
    await check({ page, inbox, gateChip });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
const nothing = "Nothing is waiting on staff.";

try {
  await open({ readiness: () => null }, async ({ page, inbox, gateChip }) => {
    await inbox
      .getByText("Device checks could not be loaded", { exact: false })
      .waitFor();
    await inbox
      .getByText("Could not confirm whether anything is waiting.", {
        exact: false,
      })
      .waitFor();
    assert.equal(await gateChip.innerText(), "Entry gate ?");
    assert.equal(await page.getByText(nothing).count(), 0);
    assert.equal(
      await page.getByText("No devices have reported yet.").count(),
      0,
    );
  });
  console.log(
    "PASS: device checks answer 503, waivers answer: the page says so",
  );

  await open(
    {
      readiness: () => ({
        rows: [report(1, { passed: false, failed_checks: ["camera"] })],
        total: 1,
      }),
      overrides: () => null,
    },
    async ({ inbox, gateChip }) => {
      await inbox
        .getByText("Waivers could not be loaded", { exact: false })
        .waitFor();
      await inbox.getByText("Person 1", { exact: true }).waitFor();
      assert.equal(await gateChip.innerText(), "Entry gate 1");
    },
  );
  console.log("PASS: waivers answer 503: blocks are shown with a warning");

  await open(
    { readiness: () => ({ rows: reports(100), total: 5_000 }) },
    async ({ page, inbox }) => {
      await inbox
        .getByText("Only 100 of 5,000 device reports could be read just now", {
          exact: false,
        })
        .waitFor();
      assert.equal(await page.getByText(nothing).count(), 0);
    },
  );
  await open(
    { readiness: () => ({ rows: reports(500) }) },
    async ({ page, inbox }) => {
      await inbox
        .getByText("The server lists at most 500 device reports", {
          exact: false,
        })
        .waitFor();
      assert.equal(await page.getByText(nothing).count(), 0);
    },
  );
  console.log("PASS: a list that is cut says so, with and without a total");

  // The one blocked computer reported first, so it is the last of 1,200 rows.
  const all = [
    ...reports(1_199),
    report(1_199, { passed: false, failed_checks: ["camera"] }),
  ];
  const asked = [];
  await open(
    {
      readiness: (query) => {
        const offset = Number(query.get("offset") ?? 0);
        const limit = Number(query.get("limit") ?? 100);
        asked.push(offset);
        return { rows: all.slice(offset, offset + limit), total: all.length };
      },
    },
    async ({ page, inbox, gateChip }) => {
      await inbox.getByText("Person 1199", { exact: true }).waitFor();
      assert.equal(await gateChip.innerText(), "Entry gate 1");
      assert.deepEqual(asked, [0, 500, 1_000]);
      const table = page.getByRole("table", {
        name: "Entry-gate device reports",
      });
      assert.equal(await table.getByRole("row").count(), 201);
      await page
        .getByRole("navigation", { name: "Entry-gate reports pages" })
        .getByText("1 to 200 of 1,200")
        .waitFor();
    },
  );
  console.log(
    "PASS: every page is read, and the table draws one page at a time",
  );

  await open(
    { readiness: () => ({ rows: [], total: 0 }) },
    async ({ page, inbox, gateChip }) => {
      await inbox.getByText(nothing).waitFor();
      assert.equal(await gateChip.innerText(), "Entry gate 0");
      await page.getByText("No devices have reported yet.").waitFor();
    },
  );
  console.log("PASS: with both lists read and empty, nothing is waiting");
} finally {
  await browser.close();
}
