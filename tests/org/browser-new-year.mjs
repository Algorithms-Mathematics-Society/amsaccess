// A page is built in one year and opened in the next. What the browser draws
// must still be what the build wrote, or React reports an error and draws the
// whole page again.
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const PAGES = ["/", "/product", "/pricing", "/docs", "/changelog", "/contact", "/about", "/org/login", "/org/signup", "/firms"];

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
});
try {
  const context = await browser.newContext();
  const now = new Date();
  await context.clock.install({ time: new Date(now).setFullYear(now.getFullYear() + 1) });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`${new URL(page.url()).pathname}: ${error.message}`));
  // Only this site: nothing here may reach a real service.
  await page.route("**/*", (route) =>
    route.request().url().startsWith(base) ? route.continue() : route.abort(),
  );
  for (const path of PAGES) {
    const response = await page.goto(base + path, { waitUntil: "load" });
    assert.equal(response.status(), 200, path);
    // React has taken the page over once its nodes carry its own properties.
    await page.waitForFunction(() =>
      [...document.querySelectorAll("body *")].some((node) =>
        Object.keys(node).some((key) => key.startsWith("__reactProps")),
      ),
    );
    await page.clock.runFor(500);
  }
  assert.equal(await page.evaluate(() => new Date().getFullYear()), now.getFullYear() + 1);
  assert.deepEqual(errors, []);
  await page.goto(`${base}/org/login`);
  const written = await page.locator("#site-footer").innerText();
  assert.match(written, /© \d{4} AMS Access/);
} finally {
  await browser.close();
}
console.log("PASS: pages opened a year after the build are drawn once");
