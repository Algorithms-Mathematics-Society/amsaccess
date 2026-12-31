// Isolated production build only. Every API call is mocked; external origins blocked.
// A lab without webcams: the camera waiver for many computers, one request each,
// and taking it back. All names are made up.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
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
const HOUR = 3_600_000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(test, what, ms = 15_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(25))
    if (await test()) return;
  throw new Error(`Not reached: ${what}`);
}

const FIRST = ["Asha", "Bela", "Charu", "Dev", "Esha", "Farid", "Gita", "Hari", "Isha", "Jatin"];
const LAST = ["Example", "Sample", "Muster", "Testwala", "Specimen", "Model"];
const NORTH = "Northfield Institute of Technology";
const SOUTH = "Southbank Engineering College";

/** One made-up contest: the lists the API serves, and what it was asked to write. */
class Server {
  constructor() {
    this.sessions = [];
    this.reports = [];
    this.roster = [];
    this.grants = [];
    this.writes = [];
    this.open = 0;
    this.mostOpen = 0;
    this.contest = {};
    /** What happens to one write: see `write`. */
    this.fate = () => "ok";
    this.delay = 0;
    this.signedOut = false;
    this.overridesDown = false;
    this.role = "admin";
    /** The API that is live leaves the cause of a failed check out. */
    this.sendsDetails = true;
    this.sessionsDown = false;
    /** More than the sessions it hands out: the list is cut. */
    this.sessionTotal = null;
    /** The list of participants waits for this. */
    this.rosterReady = Promise.resolve();
  }
  add(n, college, { report = "camera", details, passed = false, ...session } = {}) {
    const id = String(n).padStart(3, "0");
    const name = `${FIRST[n % 10]} ${LAST[Math.floor(n / 10) % 6]} ${id}`;
    const row = {
      uid: `session-${id}`,
      user_uid: `user-${id}`,
      login_id: `lab-${id}`,
      display_name: name,
      status: "pending",
      started_at: null,
      last_seen_at: new Date().toISOString(),
      device_fingerprint: `${id}0f1e0-4d2c-4b3a-8a1b-0c0ffee00${id}`,
      violation_count: 0,
      resume_count: 0,
      idle_seconds: 20,
      resume_pending: false,
      has_entry_photo: false,
      has_exit_photo: false,
      entry_photo_at: null,
      exit_photo_at: null,
      ...session,
    };
    this.sessions.push(row);
    this.roster.push({ user_uid: row.user_uid, login_id: row.login_id, display_name: name, college });
    if (report)
      this.reports.unshift({
        uid: `report-${id}`,
        device_fingerprint: row.device_fingerprint,
        os_name: "windows",
        app_version: "6.3.1",
        passed,
        failed_checks: passed ? [] : [report],
        ...(!passed && this.sendsDetails && {
          failed_details: { [report]: details ?? "camera unavailable (missing)" },
        }),
        display_name: name,
        created_at: new Date().toISOString(),
      });
    return name;
  }
  /** What the API does with one write. "lost": done, but the answer is cut off. */
  async write(action, uid, body) {
    this.writes.push({ action, uid, body });
    this.mostOpen = Math.max(this.mostOpen, ++this.open);
    if (this.delay) await wait(this.delay);
    const fate = this.fate({ action, uid, body, n: this.writes.length });
    let made = {};
    if (fate === "ok" || fate === "lost" || fate === "done-500") {
      if (action === "grant-override") {
        made = {
          uid: `grant-${this.grants.length}`,
          ...body,
          minutes: undefined,
          expires_at: new Date(Date.now() + body.minutes * 60_000).toISOString(),
          revoked: false,
          granted_by: "Staff",
        };
        this.grants.unshift(made);
      } else {
        made = this.grants.find((grant) => grant.uid === uid);
        made.revoked = true;
      }
    }
    this.open--;
    return { fate, made };
  }
}

async function visit(server, { width = 1440, height = 1000, touch = false } = {}, check) {
  const context = await browser.newContext({
    viewport: { width, height },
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
  page.setDefaultTimeout(15_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const ok = (data, status = 200, headers = {}) =>
      route
        .fulfill({
          status,
          headers,
          contentType: "application/json",
          body: JSON.stringify(data),
        })
        .catch(() => {});
    if (url.pathname === "/api/auth/me")
      return server.signedOut
        ? ok({ error: "Not signed in." }, 401)
        : ok({
            role: server.role,
            uid: "99999999-9999-4999-8999-999999999999",
            session_expires_at: Date.now() + 5 * HOUR,
          });
    if (server.signedOut) return ok({ error: "Sign in required." }, 401);
    if (url.pathname === `/api/org/contests/${contestUid}`)
      return ok({
        uid: contestUid,
        title: "Lab round",
        status: "running",
        starts_at: new Date(Date.now() - 600_000).toISOString(),
        ends_at: new Date(Date.now() + 3 * HOUR).toISOString(),
        is_practice: false,
        invite_code: null,
        problems: [],
        frozen: false,
        ...server.contest,
      });
    if (url.pathname.endsWith("/participants")) {
      await server.rosterReady;
      return ok(server.roster);
    }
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
      const params = url.searchParams;
      if (request.method() === "POST") {
        const { fate, made } = await server.write(
          params.get("action"),
          params.get("uid"),
          request.postDataJSON(),
        );
        if (fate === "ok") return ok(made);
        if (fate === "lost" || fate === "dropped")
          return route.abort("connectionreset").catch(() => {});
        if (fate === "done-500") return ok({ error: "Cannot reach the API." }, 502);
        return ok(
          { error: fate.error ?? "Something went wrong." },
          fate.status,
          fate.retryAfter ? { "Retry-After": fate.retryAfter } : {},
        );
      }
      const view = params.get("view");
      if (view === "overrides" && server.overridesDown)
        return ok({ error: "Unavailable" }, 503);
      if (view === "sessions") {
        if (server.sessionsDown) return ok({ error: "Unavailable" }, 503);
        const { sessionTotal: total } = server;
        return ok(
          url.searchParams.has("offset") ? [] : server.sessions,
          200,
          total ? { "X-Total-Count": String(total) } : {},
        );
      }
      return ok(
        view === "readiness"
            ? server.reports.slice(0, 500)
            : view === "overrides"
              ? server.grants.slice(0, 200)
              : [],
      );
    }
    throw new Error("Unexpected API " + url.pathname);
  });
  const opener = page.getByRole("button", { name: /^(Waive the camera for several|Waiving the camera)/ });
  const panel = page.getByRole("dialog", { name: "Waive the camera for several students" });
  const question = page.getByRole("dialog", { name: /^Waive the camera for \d+ computer/ });
  const row = (name) => panel.getByRole("checkbox", { name });
  const act = panel.getByRole("button", { name: /^Waive(…| for)/ });
  const result = panel.getByRole("group", { name: "Result" });
  const college = panel.getByLabel("College", { exact: true });
  /** Reads the lists again now, not in ten seconds. */
  const refresh = () => page.evaluate(() => window.dispatchEvent(new Event("focus")));
  /** Picks a college, ticks everybody, gives the reason and confirms. */
  const waiveAll = async (label, { reason = "Lab without webcams", look } = {}) => {
    await college.selectOption({ label });
    await panel.getByRole("button", { name: /^Tick all/ }).click();
    await panel.getByLabel("Reason", { exact: true }).fill(reason);
    await act.click();
    await look?.();
    await question.getByRole("button", { name: /^Waive for/ }).click();
  };
  const picture = async (name) => {
    if (!pictures) return;
    await wait(500); // The colours of the buttons fade.
    await page.screenshot({ path: `${pictures}/${name}.png` });
  };
  const fits = async (what) =>
    assert.deepEqual(
      await page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll("[role=dialog], [role=dialog] > div")]
          // The tabs of the menu are made to scroll.
          .filter((el) => el.scrollWidth > el.clientWidth + 1 && !el.className.includes("overflow-x-auto"))
          .map((el) => `${el.tagName} ${el.className} ${el.scrollWidth} > ${el.clientWidth}`),
      ),
      [],
      `no sideways scrolling: ${what}`,
    );
  try {
    await page.goto(`${base}/org/contests/${contestUid}#invigilation`);
    await opener.waitFor();
    await check({
      page, opener, panel, question, row, act, result, college, refresh,
      waiveAll, picture, fits, context,
    });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const devicesOf = (writes) => writes.map((write) => write.body?.device_fingerprint);
const unique = (list) => new Set(list).size === list.length;

/** Two colleges, and one of everybody who must not be in the list. */
function lab() {
  const server = new Server();
  for (let n = 0; n < 60; n++) server.add(n, NORTH);
  // The app of these said nothing, or that a camera is there.
  server.add(60, NORTH, { report: null });
  server.add(61, NORTH, { report: null, status: "active", started_at: new Date().toISOString() });
  server.add(62, NORTH, { details: "camera unavailable (denied)" });
  for (let n = 63; n < 80; n++) server.add(n, SOUTH);
  server.add(80, "");
  const hidden = {
    writing: server.add(81, NORTH, { report: null, status: "active", has_entry_photo: true }),
    entered: server.add(82, NORTH, { status: "active", passed: true }),
    ready: server.add(83, NORTH, { passed: true }),
    finished: server.add(84, NORTH, { status: "submitted" }),
    unknown: server.add(85, NORTH, { report: null, device_fingerprint: "" }),
  };
  return { server, hidden };
}

try {
  for (const [width, touch] of [
    [1440, false],
    [1280, false],
    [390, true],
    [320, true],
  ]) {
    const { server, hidden } = lab();
    await visit(server, { width, touch, height: touch ? 844 : 1000 }, async (at) => {
      const { page, panel, question, act, college, row, result, refresh, picture, fits } = at;
      await at.opener.click();
      await college.waitFor();
      await until(
        async () => (await college.locator("option").count()) === 4,
        "the colleges arrive",
      );
      assert.deepEqual(await college.locator("option").allTextContents(), [
        "Choose a college",
        `${NORTH} (63)`,
        `${SOUTH} (17)`,
        "No college in the list (1)",
      ]);
      assert.equal(await panel.getByRole("checkbox").count(), 0, "a college first");
      await fits("before the choice");
      await college.selectOption({ label: `${NORTH} (63)` });
      assert.equal(await panel.getByRole("checkbox").count(), 63);
      assert.equal(await panel.getByRole("checkbox", { checked: true }).count(), 0, "nobody by itself");
      for (const [why, name] of Object.entries(hidden))
        assert.equal(await row(name).count(), 0, why);
      for (const text of [
        "1 through every check already",
        "1 without a computer the server knows",
        'does not say whether there is a webcam',
      ])
        await panel.getByText(text, { exact: false }).waitFor();
      assert.equal(await row(/060.*Nothing reported/).count(), 1);
      assert.equal(await row(/062.*Has a camera that does not work yet/).count(), 1);
      assert.equal(await row(/lab-000.*Reported no camera/).count(), 1, "name, login ID and report");

      await panel.getByRole("button", { name: "Tick only the 60 that reported no camera" }).click();
      assert.equal(await panel.getByRole("checkbox", { checked: true }).count(), 60);
      assert.equal(await row(/060/).isChecked(), false);
      await panel.getByText("60 of 63 ticked").waitFor();
      assert.equal(await act.isDisabled(), true, "a reason is needed");
      await panel.getByText("Give a reason.").waitFor();
      await picture(`choose-${width}`);
      if (touch)
        for (const control of await panel.locator("button, select, input:not([type=checkbox]), li label").all())
          assert((await control.boundingBox()).height >= 44, `44 px: ${await control.innerText()}`);
      await fits("the choice");
      const reason = panel.getByLabel("Reason", { exact: true });
      await reason.fill("   ");
      assert.equal(await act.isDisabled(), true);
      await reason.fill(" Lab without webcams ");
      const length = panel.getByLabel("How long");
      assert.equal(await length.inputValue(), "contest-end", "until the end is the usual one");
      assert.deepEqual(await length.locator("option").allTextContents(), ["Until the contest ends", "2 hours"]);

      // One more by hand, who reported nothing: the last look says so.
      await row(/060/).check();
      await act.click();
      await question.getByText("Lab without webcams").waitFor();
      await question.getByText("1 computer did not report a missing camera", { exact: false }).waitFor();
      await question.getByText("and 53 more", { exact: false }).waitFor();
      assert.equal(await question.getByText("more than 200 waivers", { exact: false }).count(), 0);
      assert.equal(await question.getByText("reported that the camera does not work", { exact: false }).count(), 0);
      assert.equal(await question.getByRole("heading").innerText(), "Waive the camera for 61 computers?");
      await picture(`last-look-${width}`);
      await fits("the last look");
      await question.getByRole("button", { name: "Go back" }).click();
      assert.deepEqual(server.writes, [], "going back sends nothing");
      await row(/060/).uncheck();
      await act.click();
      await question.getByRole("button", { name: "Waive for 60 computers" }).click();
      await result.waitFor();
      await result.getByText("60 computers may go on without a camera.", { exact: false }).waitFor();

      const expected = server.sessions.slice(0, 60).map((s) => s.device_fingerprint);
      assert.equal(server.writes.length, 60);
      assert.deepEqual(new Set(devicesOf(server.writes)), new Set(expected));
      for (const { action, uid, body } of server.writes) {
        assert.equal(action, "grant-override");
        assert.equal(uid, null);
        assert.deepEqual(Object.keys(body), ["device_fingerprint", "check_kind", "reason", "minutes"]);
        assert.equal(body.check_kind, "camera");
        assert.equal(body.reason, "Lab without webcams");
        // Three hours and a quarter of one; the page may be a minute old.
        assert(body.minutes <= 195 && body.minutes >= 193, `${body.minutes} minutes`);
      }
      assert(server.mostOpen <= 4, `${server.mostOpen} at a time`);
      if (width === 1440 && process.env.EVIDENCE_FILE)
        writeFileSync(process.env.EVIDENCE_FILE, JSON.stringify(server.writes.map((w) => w.body), null, 1));
      await picture(`result-${width}`);
      await fits("the result");

      // Those are gone from the list; the next one appears by itself, unticked.
      await panel.getByText("0 of 3 ticked").waitFor();
      const late = server.add(90, NORTH);
      await refresh();
      await row(new RegExp(late)).waitFor();
      assert.equal(await row(new RegExp(late)).isChecked(), false);
      assert.equal(await reason.inputValue(), " Lab without webcams ", "ready for the next");
      await row(new RegExp(late)).check();
      await act.click();
      await question.getByRole("button", { name: "Waive for 1 computer" }).click();
      await result.getByText("1 computer may go on", { exact: false }).waitFor();
      assert.equal(server.writes.length, 61);
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "detached" });

      // The list says whose they are, and takes them back together.
      const waivers = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Waivers/ }) });
      const entry = waivers.locator("tbody tr, li").filter({ hasText: late });
      await entry.getByText(NORTH).waitFor();
      await entry.getByText(/\d\d:\d\d/).waitFor();
      await entry.getByText("Lab without webcams · given by Staff").waitFor();
      await waivers.getByRole("heading").getByText("61 active").waitFor();
      await waivers.evaluate((el) => {
        el.scrollIntoView({ behavior: "instant" });
        scrollBy({ top: -140, behavior: "instant" });
      });
      await picture(`waivers-${width}`);
      await fits("the waivers");
      await waivers.getByRole("button", { name: "Revoke several…" }).click();
      const back = page.getByRole("dialog", { name: "Revoke several camera waivers" });
      await back.getByRole("checkbox", { name: new RegExp(late) }).waitFor();
      assert.equal(await back.getByRole("checkbox").count(), 61);
      await back.getByLabel("Find by name or login ID").fill("lab-00");
      await back.getByRole("button", { name: "Tick all 10 found" }).click();
      await picture(`revoke-${width}`);
      await fits("taking back");
      await back.getByRole("button", { name: "Revoke 10 waivers…" }).click();
      const sure = page.getByRole("dialog", { name: "Revoke 10 waivers?" });
      await sure.getByRole("button", { name: "Cancel" }).click();
      assert.equal(server.writes.length, 61, "cancel sends nothing");
      await back.getByRole("button", { name: "Revoke 10 waivers…" }).click();
      await sure.getByRole("button", { name: "Revoke 10 waivers" }).click();
      await back.getByText("10 waivers revoked.").waitFor();
      const taken = server.writes.slice(61);
      assert.equal(taken.length, 10);
      assert(taken.every((w) => w.action === "revoke-override" && w.uid && !w.body));
      assert(unique(taken.map((w) => w.uid)));
      assert.equal(server.grants.filter((g) => g.revoked).length, 10);
      await until(async () => (await back.getByRole("checkbox").count()) === 0, "they left the list");
      await back.getByLabel("Find by name or login ID").fill("");
      assert.equal(await back.getByRole("checkbox").count(), 51);
    });
    console.log(`PASS: ${width} px: a college is waived and taken back, one request per computer`);
  }

  {
    const server = new Server();
    for (let n = 0; n < 300; n++) server.add(n, n < 280 ? NORTH : SOUTH, { report: null });
    server.delay = 20;
    await visit(server, {}, async ({ page, opener, panel, college, waiveAll, result, row }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 3, "the colleges arrive");
      await college.selectOption({ label: `${NORTH} (280)` });
      assert.equal(await panel.getByRole("checkbox").count(), 200, "one page is drawn");
      await panel.getByLabel("Find by name or login ID").fill("lab-279");
      assert.equal(await row(/lab-279/).count(), 1, "the search covers every page");
      await waiveAll(`${NORTH} (280)`, {
        look: () => page.getByText("That makes more than 200 waivers in this contest.", { exact: false }).waitFor(),
      });
      await result.getByText("280 computers may go on", { exact: false }).waitFor({ timeout: 60_000 });
      assert.equal(server.writes.length, 280);
      assert(unique(devicesOf(server.writes)));
      assert(server.mostOpen <= 4);
      await panel.getByText("0 of 0 ticked").waitFor();
      await page.keyboard.press("Escape");

      // The server lists 200. This page still knows the other 80.
      const waivers = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Waivers/ }) });
      await waivers.getByText("The server lists at most 200 waivers, newest first.", { exact: false }).waitFor();
      await waivers.getByText("280 active").waitFor();
      await waivers.getByRole("button", { name: "Revoke several…" }).click();
      const back = page.getByRole("dialog", { name: "Revoke several camera waivers" });
      await back.getByRole("button", { name: "Tick all 280" }).click();
      await back.getByRole("button", { name: "Revoke 280 waivers…" }).click();
      await page.getByRole("button", { name: "Revoke 280 waivers", exact: true }).click();
      await back
        .getByText("280 waivers revoked. The server lists at most 200 waivers, so older ones may still hold.")
        .waitFor({ timeout: 60_000 });
      assert.equal(server.grants.filter((g) => !g.revoked).length, 0);
    });
    console.log("PASS: 300 waiting: 280 waived and taken back, also those the server no longer lists");
  }

  {
    const { server } = lab();
    server.delay = 150;
    await visit(server, {}, async ({ page, opener, panel, college, act, question, result }) => {
      await opener.click();
      await college.selectOption({ label: `${NORTH} (63)` });
      await panel.getByRole("button", { name: "Tick all 63" }).click();
      await panel.getByLabel("Reason", { exact: true }).fill("Lab");
      await act.dblclick();
      await question.waitFor();
      await wait(400);
      assert.deepEqual(server.writes, [], "a double press does not answer the question");
      await question.getByRole("button", { name: /^Waive for/ }).dblclick();
      await panel.getByRole("progressbar").waitFor();
      assert.equal(await act.isDisabled(), true, "one run at a time");
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "detached" });
      await page.getByRole("button", { name: /^Waiving the camera: \d+ of 63/ }).waitFor();
      await page.getByRole("button", { name: /^Waive the camera for several…$/ }).waitFor({ timeout: 30_000 });
      assert.equal(server.writes.length, 63);
      assert(unique(devicesOf(server.writes)));
      await opener.click();
      await result.getByText("63 computers may go on", { exact: false }).waitFor();
    });
    console.log("PASS: a double press and a closed panel send nothing twice, and the result waits");
  }

  {
    const { server } = lab();
    server.delay = 100;
    await visit(server, {}, async ({ opener, panel, college, waiveAll, result }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await waiveAll(`${NORTH} (63)`);
      await until(() => server.writes.length >= 8, "some are sent");
      await panel.getByRole("button", { name: "Stop" }).click();
      await result.waitFor();
      const sent = server.writes.length;
      assert(sent < 63);
      await result.getByText(`${sent} computers may go on`, { exact: false }).waitFor();
      await result.getByRole("list", { name: "Not done" }).getByText("Not sent. You stopped it.").first().waitFor();
      await result.getByRole("button", { name: `Try again (${63 - sent})` }).click();
      await result.getByText("63 computers may go on", { exact: false }).waitFor({ timeout: 30_000 });
      assert.equal(server.writes.length, 63);
      assert(unique(devicesOf(server.writes)));
    });
    console.log("PASS: stopped in the middle, the rest is sent once afterwards");
  }

  {
    const { server } = lab();
    // Of the 17 of the second college: two lost answers of which one arrived, a
    // gateway error for one that arrived, one for one that did not, a refusal.
    const fates = { 4: "lost", 5: "dropped", 6: "done-500", 7: { status: 500 }, 8: { status: 409, error: "Busy." } };
    server.fate = ({ n }) => fates[n] ?? "ok";
    await visit(server, {}, async ({ opener, panel, college, act, waiveAll, result, picture }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await waiveAll(`${SOUTH} (17)`);
      await result.getByText("14 computers may go on", { exact: false }).waitFor();
      await result.getByText("3 computers not done.", { exact: false }).waitFor();
      const open = result.getByRole("list", { name: "Not done" });
      assert.equal(await open.getByRole("listitem").count(), 3);
      assert.equal(await open.getByText("The server did not answer, and it was not done.").count(), 2);
      assert.equal(await open.getByText("Busy.").count(), 1);
      // Who is left would be lost with the result.
      await panel.getByRole("button", { name: /^Tick all/ }).click();
      assert.equal(await act.isDisabled(), true);
      await panel.getByText('First press "Try again" or "Hide this result" above.').waitFor();
      await picture("result-failed-1440");
      assert.equal(server.writes.length, 17);
      const failed = devicesOf([4, 6, 7].map((n) => server.writes[n]));
      await result.getByRole("button", { name: "Try again (3)" }).click();
      await result.getByText("17 computers may go on", { exact: false }).waitFor();
      assert.deepEqual(new Set(devicesOf(server.writes.slice(17))), new Set(failed));
      assert.equal(server.writes.length, 20);
      assert.equal(server.grants.length, 17, "nobody has two");
    });
    console.log("PASS: lost answers are looked up, and only what failed is sent again");
  }

  {
    const { server } = lab();
    server.fate = ({ n }) => {
      if (n === 3) server.overridesDown = true;
      return n >= 3 ? "lost" : "ok";
    };
    await visit(server, {}, async ({ opener, college, waiveAll, result }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await waiveAll(`${NORTH} (63)`);
      await result.waitFor();
      await result.getByText(/For \d+ computers it is not known/).waitFor();
      const sent = server.writes.length;
      assert(sent < 30, "a server without answers is not asked to the end");
      // The list is still away: nothing may be sent.
      await result.getByRole("button", { name: /^Try again/ }).click();
      await result.getByText("Nothing was sent, because the list of waivers could not be read").waitFor();
      assert.equal(server.writes.length, sent);
      server.overridesDown = false;
      server.fate = () => "ok";
      await result.getByRole("button", { name: /^Try again/ }).click();
      await result.getByText("63 computers may go on", { exact: false }).waitFor();
      assert(unique(devicesOf(server.writes)), "what had arrived is not sent again");
      assert.equal(server.grants.length, 63);
    });
    console.log("PASS: a lost connection claims nothing and sends nothing twice");
  }

  {
    const { server } = lab();
    server.fate = () => ({ status: 403, error: "insufficient role" });
    await visit(server, {}, async ({ opener, college, waiveAll, result }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await waiveAll(`${NORTH} (63)`);
      await result.getByText("No waiver was given.", { exact: false }).waitFor();
      assert(server.writes.length <= 4, "one refusal of the role is enough");
      await result.getByText("63 computers not done.", { exact: false }).waitFor();
      await result.getByRole("list", { name: "Not done" }).getByText("insufficient role", { exact: false }).first().waitFor();
    });
    console.log("PASS: a role without the right is told so after the first requests");
  }

  {
    const { server } = lab();
    server.fate = ({ n }) => {
      if (n < 5) return "ok";
      server.signedOut = true;
      return { status: 401, error: "Sign in required." };
    };
    await visit(server, {}, async ({ page, opener, panel, college, waiveAll, result }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await waiveAll(`${NORTH} (63)`);
      await result.getByText("4 computers may go on", { exact: false }).waitFor();
      await result.getByText("59 computers not done.", { exact: false }).waitFor();
      const sent = server.writes.length;
      assert(sent <= 8);
      await page.keyboard.press("Escape");
      await page.getByRole("alert").filter({ hasText: "Your session has expired" }).waitFor();
      // The same account signs in again in another tab and comes back.
      server.signedOut = false;
      server.fate = () => "ok";
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.getByText("Your session has expired").waitFor({ state: "detached" });
      await page.getByRole("button", { name: /\(59 not done\)$/ }).click();
      await panel.getByRole("button", { name: "Try again (59)" }).click();
      await result.getByText("63 computers may go on", { exact: false }).waitFor({ timeout: 30_000 });
      assert.equal(server.writes.length, sent + 59);
      assert.equal(server.grants.length, 63);
    });
    console.log("PASS: an expired sign-in stops the run, and it goes on after signing in");
  }

  {
    const { server } = lab();
    server.delay = 60;
    await visit(server, {}, async ({ opener, college, waiveAll, result, refresh }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await waiveAll(`${NORTH} (63)`);
      await until(() => server.writes.length >= 4, "it runs");
      // The last one got a webcam and is through; the camera works.
      const gone = server.sessions[62];
      gone.status = "active";
      gone.has_entry_photo = true;
      await refresh();
      await result.waitFor({ timeout: 30_000 });
      if (!devicesOf(server.writes).includes(gone.device_fingerprint))
        await result.getByText("1 computer left out, nothing sent.", { exact: false }).waitFor();
      assert(!devicesOf(server.writes).includes(gone.device_fingerprint), "nothing for who is in the exam");
    });
    console.log("PASS: who gets into the exam meanwhile is left out");
  }

  {
    const { server } = lab();
    server.contest = { ends_at: new Date(Date.now() + 20 * HOUR).toISOString() };
    await visit(server, {}, async ({ page, opener, panel, college, waiveAll, result }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await panel.getByText(/^The contest ends later \(.+\)\. A waiver holds 12 hours at most, so this one stops at .+\. Whoever goes through setup after that needs a new one\.$/).waitFor();
      await waiveAll("No college in the list (1)");
      await result.waitFor();
      assert.equal(server.writes[0].body.minutes, 720);
      await page.keyboard.press("Escape");
      // The control for one computer: the camera until the end, the rest two hours.
      const live = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Live sessions/ }) });
      const one = live.locator("tbody tr").filter({ hasText: "lab-060" });
      await one.getByRole("button", { name: "Waive…", exact: true }).click();
      assert.equal(await one.getByLabel("How long").inputValue(), "contest-end");
      await one.getByLabel("Check to waive").selectOption("external_display");
      assert.equal(await one.getByLabel("How long").inputValue(), "two-hours");
      await one.getByLabel("How long").selectOption("contest-end");
      await one.getByLabel("Reason for waiver").fill("Projector");
      await one.getByRole("button", { name: "Grant", exact: true }).click();
      await until(() => server.writes.length === 2, "the grant");
      assert.deepEqual(server.writes[1].body, {
        device_fingerprint: server.sessions[60].device_fingerprint,
        check_kind: "external_display",
        reason: "Projector",
        minutes: 720,
      });
    });
    console.log("PASS: a contest longer than a waiver is said with the time it stops");
  }

  {
    const { server } = lab();
    server.contest = { is_practice: true };
    await visit(server, {}, async ({ opener, panel, college, waiveAll, result }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      assert.deepEqual(
        await panel.getByLabel("How long").locator("option").allTextContents(),
        ["2 hours"],
      );
      await waiveAll("No college in the list (1)");
      await result.waitFor();
      assert.equal(server.writes[0].body.minutes, 120);
    });
    console.log("PASS: practice has no end to wait for");
  }

  {
    const { server } = lab();
    server.overridesDown = true;
    await visit(server, {}, async ({ opener, panel, college, act, refresh }) => {
      await opener.click();
      await panel.getByText("could not be loaded, so it is not known who waits", { exact: false }).waitFor();
      assert.equal(await act.count(), 0);
      server.overridesDown = false;
      await refresh();
      await college.waitFor();
    });
    console.log("PASS: without the list of waivers nothing can be chosen");
  }

  {
    const server = new Server();
    for (let n = 0; n < 3; n++) server.add(n, NORTH);
    const odd = [
      server.add(3, NORTH, { device_fingerprint: "lab-pc-7" }),
      server.add(4, NORTH, { device_fingerprint: " lab-pc-8 ", report: null }),
    ];
    await visit(server, {}, async ({ page, opener, panel, college, row, waiveAll, result }) => {
      await opener.click();
      await college.waitFor();
      for (const name of odd) assert.equal(await row(new RegExp(name)).count(), 0);
      await panel.getByText("2 on a computer that is not known", { exact: false }).waitFor();
      await panel.getByText(odd.join(", ")).waitFor();
      await panel.getByText("Ask for this student's computer in the room", { exact: false }).waitFor();
      await waiveAll(`${NORTH} (3)`);
      await result.getByText("3 computers may go on", { exact: false }).waitFor();
      await page.keyboard.press("Escape");
      // One by one: in the inbox, beside the session, and with the report.
      const known = page.getByText("It is not known which computer this is.", { exact: false });
      await until(async () => (await known.count()) === 3, "every place says so");
      const live = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Live sessions/ }) });
      for (const login of ["lab-003", "lab-004"])
        assert.equal(await live.locator("tbody tr").filter({ hasText: login }).getByRole("button", { name: "Waive…" }).count(), 0);
      assert.deepEqual(new Set(devicesOf(server.writes)), new Set(server.sessions.slice(0, 3).map((s) => s.device_fingerprint)));
      assert.equal(server.writes.length, 3);
    });
    console.log("PASS: a waiver is given for one known computer only, from every place");
  }

  {
    const { server } = lab();
    server.reports.forEach((row) => delete row.failed_details);
    await visit(server, {}, async ({ opener, panel, college, act, row, question, result, picture }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await college.selectOption({ label: `${NORTH} (63)` });
      assert.equal(await row(/Reported that the camera does not work/).count(), 61);
      assert.equal(await panel.getByText("Reported no camera").count(), 0, "nobody said so");
      assert.equal(await panel.getByRole("button", { name: /that reported no camera/ }).count(), 0);
      await panel.getByRole("button", { name: "Tick only the 61 that reported a camera that does not work" }).click();
      await panel.getByLabel("Reason", { exact: true }).fill("Lab without webcams");
      await picture("choose-without-cause-1440");
      await act.click();
      await question.getByText("61 computers reported that the camera does not work: it may be missing, not allowed or in use.", { exact: false }).waitFor();
      assert.equal(await question.getByText("did not report a missing camera", { exact: false }).count(), 0);
      await picture("last-look-without-cause-1440");
      await question.getByRole("button", { name: "Waive for 61 computers" }).click();
      await result.getByText("61 computers may go on", { exact: false }).waitFor();
    });
    console.log("PASS: a report without a cause is not called a missing camera");
  }

  {
    const { server } = lab();
    server.fate = ({ n }) => (n > 30 ? { status: 429, error: "Too many requests.", retryAfter: "3" } : "ok");
    await visit(server, {}, async ({ opener, college, waiveAll, result }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await waiveAll(`${NORTH} (63)`);
      await result.getByText("30 computers may go on", { exact: false }).waitFor();
      const sent = server.writes.length;
      assert(sent <= 34, `${sent} sent`);
      await result.getByText("The server takes no more requests for now. It asks to wait until", { exact: false }).waitFor();
      const again = result.getByRole("button", { name: "Try again (33)" });
      assert.equal(await again.isDisabled(), true, "not before that");
      server.fate = () => "ok";
      await result.getByText("You can try again now.", { exact: false }).waitFor();
      await again.click();
      await result.getByText("63 computers may go on", { exact: false }).waitFor();
      assert.equal(server.writes.length, sent + 33);
      assert.equal(server.grants.length, 63);
    });
    console.log("PASS: a server that asks to wait is waited for, and gets the rest later");
  }

  {
    const { server } = lab();
    await visit(server, {}, async ({ page, opener, college, waiveAll, result, refresh }) => {
      await opener.click();
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      const [seat] = server.sessions;
      await waiveAll(`${NORTH} (63)`, {
        look: async () => {
          Object.assign(seat, { display_name: "Zoya Newcomer", login_id: "lab-new", uid: "session-new" });
          await refresh();
          await page.getByText("Zoya Newcomer").first().waitFor({ state: "attached" });
        },
      });
      await result.getByText("62 computers may go on", { exact: false }).waitFor();
      await result.getByText("Now at this computer: Zoya Newcomer. Nothing was sent.").waitFor();
      assert(!devicesOf(server.writes).includes(seat.device_fingerprint));
    });
    console.log("PASS: a computer where somebody else sits by now is left out");
  }

  {
    const { server } = lab();
    let ready;
    server.rosterReady = new Promise((resolve) => (ready = resolve));
    server.sessionTotal = 90;
    await visit(server, {}, async ({ opener, panel, college, refresh }) => {
      await opener.click();
      await panel.getByText("Reading the colleges…").waitFor();
      assert.equal(await college.isVisible(), false);
      ready();
      await college.waitFor();
      assert.equal(await college.locator("option").count(), 4);
      await panel.getByText("Only 86 of 90 sessions could be read just now, longest silent first.", { exact: false }).waitFor();
      server.sessionsDown = true;
      await refresh();
      await panel.getByText("The students could not be refreshed, so somebody may be missing here.", { exact: false }).waitFor();
      server.sessionsDown = false;
      server.sessionTotal = null;
      await refresh();
      const missing = panel.getByText("may be missing here", { exact: false });
      await until(async () => (await missing.count()) === 0, "everybody is there again");
    });
    console.log("PASS: the window says who may be missing, and waits for the colleges");
  }

  {
    const { server } = lab();
    await visit(server, {}, async ({ page, opener, panel, college, question, result }) => {
      const focused = (locator) =>
        until(() => locator.evaluate((el) => el === document.activeElement), "focus");
      const press = async (...keys) => {
        for (const key of keys) await page.keyboard.press(key);
      };
      await opener.focus();
      await press("Enter");
      await college.waitFor();
      await until(async () => (await college.locator("option").count()) === 4, "the colleges arrive");
      await focused(panel.getByRole("button", { name: "Close" }));
      await press("Tab");
      await focused(college);
      await page.keyboard.type("No college");
      await press("Tab");
      await page.keyboard.type("Lab");
      await press("Tab");
      await focused(panel.getByLabel("How long"));
      await press("Tab");
      await focused(panel.getByRole("button", { name: "Tick all 1" }));
      await press("Enter", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab");
      await focused(panel.getByRole("button", { name: /^Waive for 1 computer/ }));
      await press("Enter");
      await focused(question.getByRole("button", { name: "Go back" }));
      await press("Tab", "Enter");
      await result.waitFor();
      await focused(result);
      assert.equal(server.writes.length, 1);
      await press("Escape");
      await panel.waitFor({ state: "detached" });
      await focused(opener);
    });
    console.log("PASS: the keyboard alone is enough");
  }
} finally {
  await browser.close();
}
