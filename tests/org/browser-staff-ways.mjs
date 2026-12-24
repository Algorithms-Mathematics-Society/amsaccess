// The small ways around the portal: signing out, coming back after signing in,
// the full page of a person, the choices above the student list. Every API
// read is mocked and external requests are blocked.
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
  reducedMotion: "reduce",
});
const signedIn = () =>
  context.addCookies([
    {
      name: "ams_session",
      value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`,
      url: base,
    },
  ]);
const page = await context.newPage();
const errors = [],
  reads = [],
  writes = [];
page.on("pageerror", (error) => errors.push(error.message));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn, message) {
  for (let i = 0; i < 400; i++) {
    if (await fn()) return;
    await wait(25);
  }
  throw new Error(`Not reached: ${message}`);
}

const students = [
  ["Asha", "North", "CSE", 2027],
  ["Bela", "North", "ECE", 2028],
  ["Chand", "South", "CSE", 2027],
  ["Dev", "South", "Math", 2029],
].map(([name, college, branch, graduation_year], index) => ({
  uid: `u${index}`,
  username: name.toLowerCase(),
  display_name: name,
  email: `${name.toLowerCase()}@example.test`,
  mailable: true,
  contests_entered: 1,
  problems_solved: 0,
  college,
  branch,
  graduation_year,
  contests: [],
}));
const FILTERS = ["college", "branch", "graduation_year"];
let refuseLogout = true,
  narrowFacetsFail = false;
await page.route("**/*", async (route) => {
  const request = route.request(),
    url = new URL(request.url()),
    path = url.pathname;
  if (url.origin !== base) return route.abort();
  if (!path.startsWith("/api/")) return route.continue();
  const reply = (data, status = 200, headers = {}) =>
    route
      .fulfill({
        status,
        contentType: "application/json",
        headers,
        body: JSON.stringify(data),
      })
      .catch(() => {});
  if (request.method() !== "GET") {
    writes.push(`${request.method()} ${path}`);
    if (path === "/api/auth/logout") {
      if (refuseLogout) return reply({ error: "no" }, 503);
      await context.clearCookies();
      return reply({ ok: true });
    }
    if (path === "/api/auth/login") {
      await signedIn();
      return reply({ user: {} });
    }
    return reply({ error: "This test writes nothing else." }, 500);
  }
  reads.push(path + url.search);
  if (path === "/api/auth/me") return reply({ role: "admin", uid: "staff" });
  const wanted = (row) =>
    FILTERS.every((filter) => {
      const value = url.searchParams.get(filter);
      return !value || value === String(row[filter]);
    });
  if (path === "/api/org/students/facets") {
    if (narrowFacetsFail && !url.searchParams.get("college"))
      return reply({ error: "no" }, 503);
    const rows = students.filter(wanted);
    const count = (key) =>
      [...new Set(rows.map((row) => String(row[key])))].map((value) => ({
        value,
        count: rows.filter((row) => String(row[key]) === value).length,
      }));
    return reply({
      total: rows.length,
      colleges: count("college"),
      branches: count("branch"),
      graduation_years: count("graduation_year"),
    });
  }
  if (path === "/api/org/students") return reply(students.filter(wanted));
  if (path === "/api/org/support")
    return reply({ items: [], offset: 0, has_more: false });
  if (/^\/api\/org\/students\/[^/]+\/profile$/.test(path))
    return reply({ error: "No such person." }, 404);
  return reply([]);
});

try {
  await signedIn();

  // 1. Another choice can be made without clearing the first one.
  await page.goto(`${base}/org/participants`);
  const college = page.getByRole("combobox", { name: /college/i });
  const branch = page.getByRole("combobox", { name: /branch/i });
  const values = (select) =>
    select.locator("option").evaluateAll((all) =>
      all.map((option) => option.value).filter(Boolean),
    );
  await page.getByText("Asha", { exact: true }).first().waitFor();
  await college.selectOption("North");
  await until(
    async () => (await page.getByText("Chand", { exact: true }).count()) === 0,
    "only the chosen college is listed",
  );
  await until(
    async () => (await values(branch)).join() === "CSE,ECE",
    "the other list holds only what the chosen college has",
  );
  assert.deepEqual(await values(college), ["North", "South"]);
  await branch.selectOption("CSE");
  await until(
    async () => (await values(college)).join() === "North,South",
    "both colleges have this branch",
  );
  await college.selectOption("South");
  await page.getByText("Chand", { exact: true }).first().waitFor();
  assert.deepEqual(await values(branch), ["CSE", "Math"]);

  // The extra count failing must not take the list away.
  narrowFacetsFail = true;
  await branch.selectOption("Math");
  await page.getByText("Dev", { exact: true }).first().waitFor();
  assert.deepEqual(await values(college), ["South"]);
  narrowFacetsFail = false;

  // 2. The full page of a person asks for that person, not for a name that was
  // encoded twice.
  await page.goto(`${base}/org/participants/a%40b%20c`);
  await until(
    () => reads.some((read) => read.endsWith("/profile")),
    "the profile is read",
  );
  assert.deepEqual(
    reads.filter((read) => read.endsWith("/profile")).slice(0, 1),
    ["/api/org/students/a%40b%20c/profile"],
  );

  // 3. Signing out, with the keyboard. A refusal is said, and nothing is lost.
  await page.goto(`${base}/org/dashboard`);
  const signOut = page.getByRole("button", { name: "Sign out", exact: true });
  await signOut.waitFor();
  assert.equal(await signOut.count(), 1);
  await signOut.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("alert").getByText(/Could not sign out/).waitFor();
  assert.equal(new URL(page.url()).pathname, "/org/dashboard");

  // Unsaved passwords are asked about first: see browser-draft-protection.mjs.
  refuseLogout = false;
  await signOut.click();
  await page.waitForURL(/\/org\/login$/);
  assert.deepEqual(writes, ["POST /api/auth/logout", "POST /api/auth/logout"]);

  // 4. Signing in again opens the page that was asked for, with its query, and
  // the tab of a contest that stands after the #.
  await page.goto(`${base}/org/participants?q=asha#list`);
  await page.waitForURL(/\/org\/login\?next=/);
  await page.getByLabel("Email").fill("staff@example.test");
  await page.getByLabel("Password", { exact: true }).fill("not a real one");
  await page.keyboard.press("Enter");
  await page.waitForURL(`${base}/org/participants?q=asha#list`);

  // 5. On a phone the button is reachable and nothing runs off the screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/org/dashboard`);
  await signOut.waitFor();
  const box = await signOut.boundingBox();
  assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= 390);
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    "no sideways scrolling",
  );
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone.png` });
  refuseLogout = true;
  await signOut.click();
  await page.getByRole("alert").getByText(/Could not sign out/).waitFor();
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= 390),
    "the message fits too",
  );
  if (process.env.SHOTS) {
    await page.screenshot({ path: `${process.env.SHOTS}/phone-refused.png` });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: `${process.env.SHOTS}/wide.png` });
  }
  assert.deepEqual(errors, []);
  console.log(
    "Staff ways passed: filters, person page, sign out, return after sign in",
  );
} catch (error) {
  console.error("URL", page.url(), reads.slice(-8), writes);
  throw error;
} finally {
  await browser.close();
}
