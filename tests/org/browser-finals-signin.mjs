// Production bundle, mocked API only. Never use real participant data or credentials.
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.ORG_TEST_URL || "http://127.0.0.1:3124";
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROMIUM_PATH || process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  args: ["--no-sandbox"],
});

try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // What the login route answers next: status, body, Retry-After.
  let answer;
  const sent = [];
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname !== "/api/finals/interviews/login") return route.continue();
    sent.push(route.request().postDataJSON());
    return route.fulfill({
      status: answer.status,
      contentType: "application/json",
      headers: answer.retryAfter ? { "Retry-After": answer.retryAfter } : {},
      body: JSON.stringify({ error: answer.error }),
    });
  });
  await page.goto(`${base}/finals/interviews/slots`);
  await page.getByLabel("Login ID").fill("ams-0412");
  await page.getByLabel("Password").fill("correct horse");
  const submit = async (next) => {
    answer = next;
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("button", { name: "Sign in" }).waitFor();
    return page.getByRole("alert").filter({ hasText: /\S/ }).innerText();
  };
  const busy = "Sign-in is busy. Wait a few seconds and try again.";

  // The API said how long: the form says it too.
  assert.equal(
    await submit({ status: 503, error: busy, retryAfter: "5" }),
    "Sign-in is busy. Try again in 5 seconds.",
  );
  assert.equal(
    await submit({
      status: 429,
      error: "Too many attempts. Try again shortly.",
      retryAfter: "42",
    }),
    "Too many attempts. Try again in 42 seconds.",
  );
  // No header, or one that is not a sane wait: the message as sent.
  assert.equal(await submit({ status: 503, error: busy }), busy);
  assert.equal(
    await submit({ status: 503, error: busy, retryAfter: "86400" }),
    busy,
  );
  // A wrong credential is not a wait, whatever headers come with it.
  assert.equal(
    await submit({
      status: 401,
      error: "That login id and password did not match.",
      retryAfter: "5",
    }),
    "That login id and password did not match.",
  );
  assert.equal(sent.length, 5);
  assert.deepEqual(sent[0], { login_id: "ams-0412", password: "correct horse" });
  assert.deepEqual(errors, []);
  console.log("PASS finalist sign-in shows a bounded Retry-After wait");
} finally {
  await browser.close();
}
