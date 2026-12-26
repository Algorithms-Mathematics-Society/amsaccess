// Production build, mocked API only. The question of the console, on the page
// of contests: a second press meant for the button that opened it is no answer,
// and in a low window the whole question can be read and its word typed.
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

async function until(check, message) {
  for (let i = 0; i < 80; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(message);
}

const long = "Winter Championship of the Universities and Technical Institutes, Regional Qualifier, Second Sitting";

async function scenario(name, view, title, run, practice = true) {
  const context = await browser.newContext(view);
  await context.addCookies([
    { name: "ams_session", value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`, url: base },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  recordPageErrors(page, errors);
  const writes = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const reply = (data, status = 200) =>
      route
        .fulfill({ status, contentType: "application/json", body: JSON.stringify(data) })
        .catch(() => {});
    if (route.request().method() !== "GET") {
      writes.push(`${route.request().method()} ${path}`);
      return reply({});
    }
    if (path === "/api/auth/me") return reply({ role: "admin" });
    if (path === "/api/org/contests")
      return reply([
        {
          uid: "c",
          title,
          status: "running",
          starts_at: "2026-12-01T10:00:00Z",
          ends_at: "2027-12-01T13:00:00Z",
          is_practice: practice,
          frozen: false,
          problems: [],
        },
      ]);
    return reply([]);
  });
  try {
    await page.goto(`${base}/org/contests`);
    const opener = page.getByRole("button", { name: /^End now/ });
    await opener.waitFor();
    const dialog = page.getByRole("dialog");
    const red = dialog.getByRole("button", { name: practice ? "End practice" : "End contest", exact: true });
    await run({ page, opener, dialog, red, writes });
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}`);
  } finally {
    await context.close();
  }
}

const wide = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

try {
  for (const [kind, view] of [
    ["mouse", wide],
    ["finger", phone],
  ])
    await scenario(`two presses by ${kind} are one`, view, "Practice", async ({ page, opener, dialog, red, writes }) => {
      await opener.evaluate((node) => node.click());
      const { x, y } = await red.boundingBox();
      await dialog.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await opener.evaluate(
        (node, at) => (node.style.cssText = `position:fixed;left:${at.x}px;top:${at.y}px`),
        { x, y },
      );
      const press = () =>
        kind === "mouse" ? page.mouse.click(x + 30, y + 15) : page.touchscreen.tap(x + 30, y + 15);
      for (let i = 0; i < 2; i++) {
        await press();
        await page.waitForTimeout(120);
      }
      await page.waitForTimeout(500);
      assert.deepEqual(writes, []);
      assert.equal(await dialog.count(), 1);
      await press();
      await dialog.waitFor({ state: "detached" });
      assert.deepEqual(writes, ["POST /api/org/contests/c/lifecycle"]);
    });

  await scenario("a quick press elsewhere counts", wide, "Practice", async ({ opener, dialog, red, writes }) => {
    await opener.click();
    await red.click();
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(writes, ["POST /api/org/contests/c/lifecycle"]);
  });

  for (const [width, height] of [
    [667, 375],
    [740, 360],
    [320, 256],
  ])
    await scenario(`the whole question can be read in ${width} x ${height}`, { viewport: { width, height } }, long, async ({ page, opener, dialog, red }) => {
      await opener.evaluate((node) => node.click());
      await dialog.waitFor();
      const inside = (locator) =>
        locator.evaluate((node) => {
          const card = node.closest("[role=dialog]").getBoundingClientRect();
          const box = node.getBoundingClientRect();
          return { top: box.top >= card.top, bottom: box.bottom <= card.bottom };
        });
      assert((await inside(dialog.locator("h2"))).top, "it starts with its first line");
      assert.deepEqual(await inside(red), { top: true, bottom: true });
      const last = dialog.locator("p").last();
      const box = await dialog.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + 20);
      await page.mouse.wheel(0, 2000);
      await until(async () => {
        const [end, buttons] = [await last.boundingBox(), await red.boundingBox()];
        return end.y + end.height <= buttons.y - 12;
      }, "its last line is readable");
      await page.mouse.wheel(0, -2000);
      await until(async () => (await inside(dialog.locator("h2"))).top, "and back to the first");
      // With the focus on Cancel, as the dialog opens.
      for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowDown", { delay: 10 });
      await until(async () => {
        const [end, buttons] = [await last.boundingBox(), await red.boundingBox()];
        return end.y + end.height <= buttons.y - 12;
      }, "the arrow keys reach its last line too");
    });

  for (const [width, height, touch] of [
    [320, 256, false],
    [320, 256, true],
    [360, 320, false],
    [480, 270, false],
    [740, 360, false],
  ])
    for (const title of ["Finals", long])
      await scenario(
        `a word can be typed in ${width} x ${height}${touch ? " by finger" : ""}, title of ${title.length}`,
        { viewport: { width, height }, hasTouch: touch },
        title,
        async ({ page, opener, dialog, red, writes }) => {
          await opener.evaluate((node) => node.click());
          const field = dialog.getByLabel("Type END to confirm");
          await field.waitFor();
          assert(await field.evaluate((node) => node === document.activeElement));
          const seen = async () => {
            const card = await dialog.boundingBox();
            const label = await dialog.locator("label").boundingBox();
            const box = await field.boundingBox();
            return label.y >= card.y && box.y + box.height <= (await red.boundingBox()).y - 4;
          };
          await until(seen, "the field and its label are visible when it has the focus");
          await page.keyboard.type("EN");
          await page.keyboard.press("Enter");
          await until(seen, "and while typing");
          assert.deepEqual(writes, [], "half a word is no answer");
          await dialog.locator("form").evaluate((node) => {
            for (const part of [node, ...node.querySelectorAll("div")]) part.scrollTop = 0;
          });
          await page.keyboard.type("D");
          await until(seen, "typing brings the field back");
          await page.keyboard.press("Enter");
          await dialog.waitFor({ state: "detached" });
          assert.deepEqual(writes, ["POST /api/org/contests/c/lifecycle"]);
        },
        false,
      );
} finally {
  await browser.close();
}
