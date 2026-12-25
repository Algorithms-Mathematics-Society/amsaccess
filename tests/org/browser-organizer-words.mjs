// What the console says before it acts: the Reschedule form and its question,
// the resend dialog, the practice publish dialog, and "All clear" on the
// dashboard. Every API answer is made up here.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const shots = process.env.SHOT_DIR;
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
await context.addCookies([
  { name: "ams_session", value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`, url: base },
]);
const page = await context.newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

const HOUR = 3_600_000;
const iso = (hours) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + hours * HOUR).toISOString();
const problem = { uid: "cp-A", label: "A", position: 0, score: 100, title: "Problem A", time_limit_ms: 1000, memory_limit_mb: 256, judge_kind: "cp", build_status: "ready" };
const contest = (extra = {}) => ({
  uid: "c", title: "Winter Round", slug: "winter", description: "", visibility: "invite_only",
  status: "running", starts_at: iso(-1), ends_at: iso(2), is_practice: false, invite_code: "CODE",
  joined: false, frozen: false, judge_instances: null, expected_candidates: null, scoring_mode: "icpc",
  penalty_minutes: 20, languages: null, freeze_minutes_before_end: 60, verification_window_minutes: 30,
  problems: [problem], ...extra,
});
const fleet = { workers: [], live: 0, stale: 0, running_jobs: 0, queued_jobs: 0, desired: 0, driver: "x", detail: "", override: null, state: null, upcoming: [], queue_waiting: 0, queue_inflight: 0, queue_error: "", ceiling: 4 };
const plan = (extra = {}) => ({ ready: 0, holders: 0, no_email: 0, no_credential: 0, revoked: 0, holder_names: [], no_email_names: [], no_credential_names: [], revoked_names: [], ...extra });
let current = contest(), roster = plan(), rosterStatus = 200, writes = [];
await page.route("**/*", async (route) => {
  const request = route.request(), url = new URL(request.url()), path = url.pathname;
  if (url.origin !== base) return route.abort();
  if (!path.startsWith("/api/")) return route.continue();
  const ok = (json, status = 200) => route.fulfill({ status, json });
  if (request.method() !== "GET") {
    const body = request.postDataJSON();
    writes.push([request.method(), path + url.search, body]);
    if (request.method() === "PATCH") current = { ...current, starts_at: body.starts_at, ends_at: body.ends_at };
    return ok(path.endsWith("/credentials") ? { uid: "b", total: 1 } : current);
  }
  if (path === "/api/auth/me") return ok({ role: "admin" });
  if (path === "/api/org/contests") return ok([current]);
  if (path === "/api/org/problems") return ok([{ uid: "p", title: "Problem A", slug: "a", visibility: "private", created_at: iso(-48), tags: [], versions: [{ uid: "v", version: 1, has_package: true }] }]);
  if (path === "/api/org/fleet") return ok(fleet);
  if (path === "/api/org/contests/c") return ok(current);
  if (path.endsWith("/credentials")) return rosterStatus === 200 ? ok(roster) : ok({ error: "no" }, rosterStatus);
  if (path.endsWith("/submissions/summary")) return ok({ total: 0, pending: 0, verdicts: {} });
  return ok([]);
});
const open = async (state, hash = "problems") => {
  current = state;
  writes = [];
  await page.goto("about:blank");
  await page.goto(`${base}/org/contests/c#${hash}`);
  await page.getByRole("heading", { name: current.title, exact: true }).waitFor();
};
const dialog = page.getByRole("dialog");
const local = (at) => page.evaluate((value) => {
  const d = new Date(value), pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}, at);

try {
  // After "Start now" the form shows the times the contest has now.
  await open(contest({ status: "scheduled", starts_at: iso(48), ends_at: iso(51) }));
  const old = current.starts_at;
  await page.getByRole("button", { name: "Reschedule", exact: true }).click();
  await page.getByRole("button", { name: "Start now (3h)" }).click();
  await dialog.getByRole("button", { name: "Start now for 3 hours" }).click();
  await page.getByRole("button", { name: "Reschedule", exact: true }).waitFor();
  assert.equal(writes.length, 1);
  current = { ...current, status: "running" };
  const started = current.starts_at;
  assert.notEqual(started, old);
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Reschedule", exact: true }).click();
  assert.equal(await page.getByLabel("Starts").inputValue(), await local(started), "the old start is not shown again");

  // Saving with only the judges changed keeps the exact times and asks nothing.
  await page.getByLabel("Judges").fill("3");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Reschedule", exact: true }).waitFor();
  assert.deepEqual([writes[1][2].starts_at, writes[1][2].ends_at, writes[1][2].judge_instances], [started, current.ends_at, 3]);

  // Moving a live contest asks first; Cancel sends nothing.
  await open(contest());
  await page.getByRole("button", { name: "Reschedule", exact: true }).click();
  await page.getByLabel("Starts").fill(await local(iso(1)));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await dialog.getByText("Change the times of a live contest?").waitFor();
  await dialog.getByText("this stops the contest until then").waitFor();
  await shot("words-reschedule");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  assert.equal(writes.length, 0, "nothing is sent on Cancel");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await dialog.getByRole("button", { name: "Change the times" }).click();
  await page.getByRole("button", { name: "Reschedule", exact: true }).waitFor();
  assert.equal(writes.length, 1);

  // A cancelled edit is gone the next time.
  await open(contest());
  await page.getByRole("button", { name: "Reschedule", exact: true }).click();
  await page.getByLabel("Ends").fill(await local(iso(9)));
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Reschedule", exact: true }).click();
  assert.equal(await page.getByLabel("Ends").inputValue(), await local(current.ends_at));
  // A cleared time cannot be saved.
  await page.getByLabel("Ends").fill("");
  assert(await page.getByRole("button", { name: "Save", exact: true }).isDisabled());

  // A draft is seen by nobody, so its times are saved without a question.
  await open(contest({ status: "draft", starts_at: iso(48), ends_at: iso(51) }));
  await page.getByRole("button", { name: "Reschedule", exact: true }).click();
  await page.getByLabel("Ends").fill(await local(iso(52)));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Reschedule", exact: true }).waitFor();
  assert.equal(writes.length, 1);

  // Publishing: practice opens at once, a timed contest at its start.
  for (const [is_practice, says, not] of [
    [true, "it opens as soon as you publish it", "scheduled start"],
    [false, "it opens at its scheduled start", "as soon as you publish"],
  ]) {
    await open(contest({ status: "draft", is_practice, starts_at: iso(48), ends_at: iso(51) }));
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await dialog.getByText(says).waitFor();
    assert.equal(await dialog.getByText(not).count(), 0);
    if (is_practice) await shot("words-publish-practice");
    await dialog.getByRole("button", { name: "Not yet" }).click();
  }

  // Resending a login does not end the old one, and the dialog says so.
  roster = plan({ ready: 1, holders: 2 });
  await open(contest(), "participants");
  await page.getByRole("button", { name: "Credentials by email" }).click();
  await page.getByRole("checkbox", { name: /Also send to the 2/ }).check();
  await page.getByRole("button", { name: "Send to 3" }).click();
  await dialog.getByText("slips and earlier emails keep working").waitFor();
  assert.equal(await dialog.getByText(/replaced|stop working/).count(), 0);
  await shot("words-resend");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // The dashboard is only calm when the roster was looked at.
  const dashboard = async (state, people, status = 200) => {
    current = state;
    roster = people;
    rosterStatus = status;
    await page.goto("about:blank");
    await page.goto(`${base}/org/dashboard`);
  };
  const soon = contest({ status: "scheduled", starts_at: iso(48), ends_at: iso(51) });
  await dashboard(soon, plan());
  await page.getByText("Winter Round has nobody on its roster").waitFor();
  assert.equal(await page.getByText("All clear").count(), 0);
  await shot("words-dashboard-empty-roster");
  await dashboard(soon, plan({ holders: 5 }));
  await page.getByText("All clear. Nothing needs you right now.").waitFor();
  await dashboard(soon, plan(), 502);
  await page.getByText("Some checks could not run. Refresh to try again.").waitFor();
  await dashboard(soon, plan(), 403);
  await page.getByText("Rosters were not checked: your role cannot open them.").waitFor();
  await dashboard(contest(), plan());
  await page.getByText("Winter Round is live and nobody is on its roster").waitFor();
  await dashboard(contest({ status: "running", is_practice: true }), plan());
  await page.getByText("All clear. Nothing needs you right now.").waitFor();

  assert.deepEqual(errors, []);
  console.log("PASS reschedule, publish, resend and dashboard say what is true");
} finally {
  await browser.close();
}
