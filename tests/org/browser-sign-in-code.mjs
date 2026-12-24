// Staff sign-in codes on the roster. Production build, every API call mocked.
// SCREENSHOT_DIR=/some/dir saves one picture per step.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.ORG_TEST_URL || "http://localhost:3138";
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
});
const person = (i, extra = {}) => ({
  user_uid: `u${i}`, login_id: `candidate-${i}`, display_name: `Candidate ${i}`,
  revoked: false, last_login_at: null, has_passphrase: true,
  email: `candidate${i}@example.test`, mail_status: "sent",
  college: "Indian Institute of Information Technology, Kancheepuram",
  device_os: "Linux", ...extra,
});
const roster = [
  person(0, { last_login_at: "2026-12-20T10:00:00Z" }),
  person(1),
  person(2),
  person(3, { revoked: true, last_login_at: "2026-12-20T10:00:00Z" }),
];

// What the API of today answers is the second case at the end of this file.
let switched = [{ available: true }];
async function scenario(name, viewport, run) {
  const context = await browser.newContext({ viewport });
  await context.addCookies([{ name: "ams_session", value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`, url: base }]);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [], posts = [], consoleText = [];
  const state = { answer: null };
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => consoleText.push(m.text()));
  await page.route("**/*", async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const respond = (body, status = 200, headers = {}) =>
      route.fulfill({ status, headers, contentType: "application/json", body: JSON.stringify(body) }).catch(() => {});
    if (request.method() === "POST" && url.pathname.endsWith("/sign-in-code")) {
      posts.push(url.pathname);
      return state.answer(respond);
    }
    if (request.method() === "GET") {
      if (url.pathname === "/api/auth/me") return respond({ role: "admin" });
      if (url.pathname === "/api/org/sign-in-codes") {
        // After the roster is drawn, as it can happen with a slow answer.
        await row(0).waitFor();
        return respond(...switched);
      }
      if (url.pathname === "/api/org/contests/a") return respond({ uid: "a", title: "Sign-in fixture", status: "running", starts_at: "2026-01-01", ends_at: "2027-01-01", is_practice: false, problems: [], frozen: false });
      if (url.pathname.endsWith("/credentials")) return respond({ no_credential: 0, ready: 4, holders: 0, holder_names: [], no_email: 0, no_email_names: [] });
      if (url.pathname.endsWith("/participants")) return respond(roster);
      if (url.pathname.endsWith("/submissions/summary")) return respond({ total: 0, pending: 0, verdicts: {} });
      if (url.pathname.endsWith("/invigilation") || url.pathname.endsWith("/team-round/teams")) return respond([]);
    }
    errors.push(`Unexpected ${request.method()} ${url.pathname}`);
    return respond({ error: "Unmocked request" }, 500);
  });
  const row = (i) => page.getByRole("row").filter({ has: page.getByRole("button", { name: `Candidate ${i}`, exact: true }) });
  const dialog = page.getByRole("dialog");
  const code = page.getByTestId("sign-in-code");
  const open = async (i) => {
    await row(i).getByRole("button", { name: "Sign-in code", exact: true }).click();
    await dialog.waitFor();
  };
  const create = () => dialog.getByRole("button", { name: "Checked, create code", exact: true });
  const shot = async (step) => {
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/${step}.png` });
  };
  try {
    await page.goto(`${base}/org/contests/a#participants`);
    await row(0).waitFor();
    await run({ page, state, posts, row, dialog, code, open, create, shot, consoleText });
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}`);
  } finally {
    await context.close();
  }
}
const issue = (code, ms = 15 * 60_000) => (respond) =>
  respond({ code, expires_at: new Date(Date.now() + ms).toISOString() }, 201);
const desktop = { width: 1440, height: 900 };

try {
  await scenario("identity check, code, then close clears it", desktop, async ({ page, state, posts, row, dialog, code, open, create, shot, consoleText }) => {
    await page.getByText("Signed in: 1 of 3 active").waitFor();
    await page.getByText(/ever signed in to the app with this login, for any contest/).waitFor();
    assert.equal(await row(3).getByRole("button", { name: "Sign-in code" }).isDisabled(), true, "Revoked login");
    await shot("roster");

    await open(1);
    const check = await dialog.innerText();
    assert.match(check, /Check their name, college and registered phone number first/);
    assert.match(check, /Kancheepuram/);
    assert.equal(posts.length, 0, "Nothing is created before the check");
    await shot("check");

    state.answer = issue("0482135796");
    // Two clicks in one turn must not create two codes.
    await create().evaluate((button) => { button.click(); button.click(); });
    await code.waitFor();
    assert.deepEqual(posts, ["/api/org/contests/a/participants/candidate-1/sign-in-code"]);
    assert.equal(await code.textContent(), "0482135796");
    assert.ok(parseFloat(await code.evaluate((el) => getComputedStyle(el).fontSize)) >= 36, "Large");
    assert.deepEqual(await code.locator("span").allTextContents(), ["04821", "35796"], "Two groups");
    const copied = await code.evaluate((el) => { getSelection().selectAllChildren(el); return getSelection().toString(); });
    assert.equal(copied, "0482135796", "Copies without the space");
    const shown = await dialog.innerText();
    assert.match(shown, /Expires in\s+1[45]:\d\d/);
    assert.match(shown, /First type their own email address/);
    assert.match(shown, /works once, for 15 minutes/);
    assert.match(shown, /new code replaces it/);
    await shot("code");

    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    const left = await page.evaluate(() => [document.documentElement.outerHTML, location.href, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })].join("\n"));
    assert.doesNotMatch(left, /0482135796/, "Closing clears the code");
    assert.doesNotMatch(consoleText.join("\n"), /0482135796/, "Never logged");
    await open(1);
    await create().waitFor();
    assert.equal(await code.count(), 0, "Reopening starts at the check");
    assert.equal(posts.length, 1);
  });

  await scenario("an expired code leaves the screen and can be replaced", desktop, async ({ state, posts, dialog, code, open, create }) => {
    state.answer = issue("1112223334", 2500);
    await open(1);
    await create().click();
    await code.waitFor();
    await dialog.getByText(/has expired/).waitFor();
    assert.equal(await code.count(), 0);
    assert.doesNotMatch(await dialog.innerHTML(), /11122/);
    state.answer = issue("3334445556");
    await dialog.getByRole("button", { name: "Create a new code" }).click();
    await code.waitFor();
    assert.equal(await code.textContent(), "3334445556");
    assert.equal(posts.length, 2);
  });

  await scenario("a wrong laptop clock does not hide a good code", desktop, async ({ state, dialog, code, open, create }) => {
    const hoursAgo = Date.now() - 3 * 3600_000;
    state.answer = (respond) => respond(
      { code: "5556667778", expires_at: new Date(hoursAgo + 15 * 60_000).toISOString() }, 201,
      { Date: new Date(hoursAgo).toUTCString() },
    );
    await open(1);
    await create().click();
    await code.waitFor();
    assert.match(await dialog.innerText(), /Expires in\s+1[45]:\d\d/);
  });

  await scenario("404, 409 and no answer are explained", desktop, async ({ page, state, dialog, code, open, create, shot }) => {
    const alert = dialog.getByRole("alert");
    for (const reason of ["email sign-in is turned off", "Not Found"]) {
      state.answer = (respond) => respond({ error: reason }, 404);
      await open(1);
      await create().click();
      await alert.waitFor();
      assert.match(await alert.innerText(), /not switched on yet.*Show Credentials/s);
      await shot("not-switched-on");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
    }
    const conflict = "This login has been revoked. Restore it first.";
    state.answer = (respond) => respond({ error: conflict }, 409);
    await open(2);
    await create().click();
    await alert.waitFor();
    assert.equal(await alert.innerText(), conflict);
    assert.equal(await code.count(), 0);
    await shot("conflict");

    state.answer = (respond) => respond({ error: "check the conversation" }, 504);
    await dialog.getByRole("button", { name: "Try again" }).click();
    await dialog.getByText(/No code came back/).waitFor();
    state.answer = issue("7778889990");
    await dialog.getByRole("button", { name: "Try again" }).click();
    await code.waitFor();
  });

  for (const [name, answer] of [
    ["codes that are off or unknown to the API are not offered", [{ available: false }]],
    ["nothing is offered while the question fails", [{ error: "down" }, 503]],
  ]) {
    switched = answer;
    await scenario(name, desktop, async ({ page, row }) => {
      await row(1).getByRole("button", { name: "Show Credentials", exact: true }).waitFor();
      await page.waitForTimeout(1000);
      assert.equal(await page.getByText(/sign-in code/i).count(), 0);
    });
  }
  switched = [{ available: true }];

  await scenario("everything fits a 390px phone", { width: 390, height: 780 }, async ({ page, state, dialog, code, open, create, shot }) => {
    const fits = async (what) => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, `${what}: page`);
      const box = await dialog.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 780, `${what}: dialog on screen`);
      assert.ok(await dialog.evaluate((el) => [el, ...el.querySelectorAll("*")].every((n) => n.scrollWidth <= n.clientWidth || getComputedStyle(n).display === "inline")), `${what}: nothing cut off`);
    };
    await page.getByText("Signed in: 1 of 3 active").scrollIntoViewIfNeeded();
    await shot("phone-roster");
    await open(1);
    await fits("check");
    await shot("phone-check");
    state.answer = issue("9090909090");
    await create().click();
    await code.waitFor();
    await fits("code");
    await shot("phone-code");
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
  });
} finally {
  await browser.close();
}
