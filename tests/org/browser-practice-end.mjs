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

try {
  const context = await browser.newContext();
  await context.addCookies([
    {
      name: "ams_session",
      value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`,
      url: base,
    },
  ]);
  const page = await context.newPage();
  const practice = {
    uid: "practice",
    title: "Practice room",
    status: "running",
    starts_at: "2026-11-20T09:00:00Z",
    is_practice: true,
    problems: [],
  };
  const graded = {
    ...practice,
    uid: "graded",
    title: "Graded round",
    is_practice: false,
  };
  const actions = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const reply = (json) => route.fulfill({ json });
    if (request.method() === "POST") {
      assert.equal(url.pathname, "/api/org/contests/practice/lifecycle");
      const action = url.searchParams.get("action");
      assert.ok(action === "end" || action === "unarchive");
      actions.push(action);
      practice.status = action === "end" ? "archived" : "running";
      return reply(practice);
    }
    assert.equal(request.method(), "GET");
    if (url.pathname === "/api/auth/me") return reply({ role: "admin" });
    if (url.pathname === "/api/org/contests") {
      return reply(
        practice.status === "running" || url.searchParams.has("archived")
          ? [practice, graded]
          : [graded],
      );
    }
    return reply([]);
  });

  await page.goto(`${base}/org/contests`);
  const card = (name) =>
    page.getByRole("link", { name, exact: true }).locator("../..");
  const end = (name) => card(name).getByRole("button", { name: "End now" });
  const dialog = page.getByRole("dialog");

  await end(graded.title).click();
  await dialog.getByText("Type END to confirm").waitFor();
  assert.equal(
    await dialog.getByRole("button", { name: "End contest" }).isDisabled(),
    true,
  );
  await dialog.getByRole("button", { name: "Keep running" }).click();

  await end(practice.title).click();
  await dialog.getByText(/Practice ends for everyone inside/).waitFor();
  await dialog.getByRole("button", { name: "Keep running" }).click();
  assert.deepEqual(actions, []);

  await end(practice.title).click();
  await dialog.getByRole("button", { name: "End practice" }).click();
  await card(practice.title).waitFor({ state: "hidden" });
  await page
    .getByRole("button", { name: "Show archived", exact: true })
    .click();
  await card(practice.title).getByText("archived", { exact: true }).waitFor();
  await card(practice.title).getByRole("button", { name: "Restore" }).click();
  await end(practice.title).waitFor();
  assert.deepEqual(actions, ["end", "unarchive"]);
  console.log(
    "PASS practice cancellation, end, restore, and graded confirmation",
  );
} finally {
  await browser.close();
}
