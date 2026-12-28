// Layout of every public page, measured in the browser. Each rule is one that a
// visitor would see broken: a page that scrolls sideways or starts at another left
// edge than the logo above it, a heading without room, a button on a drawing.
import assert from "node:assert/strict";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const browser = await chromium.launch({
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
});
const wrong = [];

const films = new Set();

/** Nothing leaves this computer. */
const quiet = (page) => page.route("**/*", (route) => {
  const url = new URL(route.request().url());
  return url.origin !== base || /^\/(api|_next\/image)/.test(url.pathname) ? route.abort() : route.continue();
});

function rules({ path, width }) {
  const out = [];
  const box = (e) => e.getBoundingClientRect();
  const shown = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    && box(e).width > 1 && !e.closest("[aria-hidden=true],[inert]");
  const inside = (e, overflow) => {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement)
      if (overflow.test(getComputedStyle(p).overflowX)) return true;
    return false;
  };
  const label = (e) => `${e.tagName.toLowerCase()} "${e.textContent.trim().replace(/\s+/g, " ").slice(0, 30)}"`;
  const all = [...document.querySelectorAll("main *")].filter(shown);

  const screen = document.documentElement.clientWidth;
  const off = all.find((e) => (box(e).right > screen + 1 || box(e).left < -1) && !inside(e, /auto|scroll|hidden|clip/));
  if (off) out.push(`${label(off)} leaves the screen`);

  // On a wide screen the guides have a wider frame than the header, and the sign-in page a narrower one.
  if (!(/^\/(docs|org\/login)/.test(path) && width > 1024)) {
    const logo = [...document.querySelectorAll("header a svg")].find((e) => e.checkVisibility() && box(e).width > 1);
    const words = [...document.querySelectorAll("main :is(h1,h2,h3,p,li,dt,summary), aside")]
      .filter((e) => shown(e) && !inside(e, /auto|scroll/));
    const first = Math.min(...words.map((e) => box(e).left)), edge = logo && box(logo).left;
    if (!logo) out.push("no logo found to compare with");
    else if (!(Math.abs(first - edge) <= 1)) out.push(`the page starts at ${Math.round(first)} px, its logo at ${Math.round(edge)} px`);
  }

  // A heading keeps a distance from what is above it in its own column.
  const marks = "a,button,p,li,h1,h2,h3,input,select";
  for (const heading of all.filter((e) => e.matches("h1,h2,h3,h4"))) {
    let start = heading;
    while (!start.previousElementSibling && start.parentElement?.tagName !== "MAIN"
      && box(start.parentElement).top >= box(heading).top - 1) start = start.parentElement;
    const before = start.previousElementSibling;
    if (!before || !shown(before)) continue;
    const above = [before, ...before.querySelectorAll(marks)]
      .filter((e) => e.matches(marks) && shown(e) && box(e).right > box(heading).left && box(e).left < box(heading).right);
    const gap = box(heading).top - Math.max(...above.map((e) => box(e).bottom));
    if (above.length && Math.abs(gap) < 4) out.push(`${label(heading)} touches what is above it`);
  }

  // A line that ends one block and a line that begins the next, and a list set in without marks.
  const line = (e, side) => parseFloat(getComputedStyle(e)[`border${side}Width`]) > 0;
  for (const block of all) {
    const next = block.nextElementSibling;
    if (next && shown(next) && line(block, "Bottom") && line(next, "Top") && !line(block, "Left") && !line(next, "Left")
      && box(next).top - box(block).bottom > 8 && Math.abs(box(next).left - box(block).left) < 1)
      out.push(`an empty band between two lines above "${next.textContent.trim().slice(0, 30)}"`);
  }
  for (const list of all.filter((e) => e.matches("ul") && e.children.length)) {
    const style = getComputedStyle(list), item = list.children[0];
    if (parseFloat(style.paddingLeft) >= 16 && style.listStyleType === "none" && getComputedStyle(item, "::before").content === "none" && !item.querySelector("svg"))
      out.push(`the list "${item.textContent.trim().slice(0, 30)}" is set in but has no marks`);
  }

  // The link to all downloads, when it stands alone, lines up with its box.
  const link = document.querySelector('main a[href="#all-downloads"]:only-child');
  if (link) {
    const text = document.createRange();
    text.selectNodeContents(link);
    const [inner, outer] = [text.getBoundingClientRect(), box(link.parentElement)];
    if (Math.min(Math.abs(inner.left - outer.left), Math.abs(inner.right - outer.right)) > 2) out.push(`${label(link)} floats in its column`);
  }
  return out;
}

try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await quiet(page);
  const map = await (await fetch(`${base}/sitemap.xml`)).text();
  const paths = [...map.matchAll(/<loc>([^<]+)/g)].map((m) => new URL(m[1]).pathname);
  assert.ok(paths.length > 20, "the sitemap lists the public pages");
  for (const path of [...paths, "/privacy", "/terms", "/org/login"]) {
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.fonts.ready);
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const text of await page.evaluate(rules, { path, width })) wrong.push(`${path} at ${width} px: ${text}`);
    }
  }

  // The films move here, so they have their pause button. On a phone it is beside the picture, not on it.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
  await quiet(phone);
  for (const path of paths.filter((p) => p === "/" || p === "/product" || p.startsWith("/use-cases/"))) {
    await phone.goto(base + path, { waitUntil: "domcontentloaded" });
    for (const film of await phone.locator("[data-product-loop]").all()) {
      const name = await film.getAttribute("data-product-loop");
      if (films.has(name) || !(await film.isVisible())) continue;
      await film.scrollIntoViewIfNeeded();
      if ((await film.getAttribute("data-moves")) === "false") continue;
      films.add(name);
      const button = film.getByRole("button", { name: "Pause this animation" });
      if (!(await button.waitFor({ timeout: 8000 }).then(() => true, () => false))) {
        wrong.push(`${path}: "${name}" has no pause button`);
        continue;
      }
      const [picture, control, caption, after] = await film.evaluate((e) => {
        const box = (x) => x && (({ left, right, top, bottom }) => ({ left, right, top, bottom }))(x.getBoundingClientRect());
        const words = e.querySelector("figcaption"), text = document.createRange();
        if (words) text.selectNodeContents(words);
        let next = e;
        while (!next.nextElementSibling) next = next.parentElement;
        return [box(e.querySelector("img")), box(e.querySelector("button")), words && box(text), box(next.nextElementSibling).top];
      });
      const say = (text) => wrong.push(`${path} at 390 px: the pause button of "${name}" ${text}`);
      if (control.top < picture.bottom) say("lies on the drawing");
      if (caption && control.left < caption.right && control.top < caption.bottom) say("lies on the caption");
      if (control.bottom > after + 0.5) say("reaches into what follows");
    }
  }
  assert.ok(films.size > 12, `only ${films.size} films were found`);

  // The button works from the keyboard and says what it will do.
  await phone.goto(`${base}/product`, { waitUntil: "domcontentloaded" });
  const first = phone.locator('[data-product-loop][data-moves="true"]').first();
  await first.scrollIntoViewIfNeeded();
  await first.getByRole("button", { name: "Pause this animation" }).focus();
  await phone.keyboard.press("Enter");
  await first.getByRole("button", { name: "Play this animation" }).waitFor();
  await phone.keyboard.press("Space");
  await first.getByRole("button", { name: "Pause this animation" }).waitFor();

  // Questions open from the keyboard, one after the other, and show that they can.
  for (const path of ["/", "/pricing"]) {
    await phone.goto(base + path, { waitUntil: "domcontentloaded" });
    const questions = phone.locator("main details");
    assert.ok((await questions.count()) > 3, `${path} has its questions`);
    await questions.nth(0).locator("summary").focus();
    for (const [index, key] of ["Enter", "Space"].entries()) {
      const one = questions.nth(index);
      const [mark, arrow, focused] = await one.locator("summary").evaluate((e) => [
        getComputedStyle(e).display === "list-item",
        e.querySelector("svg") && e.getBoundingClientRect().right - e.querySelector("svg").getBoundingClientRect().right,
        document.activeElement === e]);
      if (mark || arrow === null || Math.abs(arrow) > 1) wrong.push(`${path}: a question shows the triangle of the browser, not the arrow at its right end`);
      assert.ok(focused, `question ${index + 1} of ${path} has the focus`);
      await phone.keyboard.press(key);
      assert.ok(await one.evaluate((e) => e.open), `${key} opens a question of ${path}`);
      await phone.keyboard.press(key);
      assert.ok(!(await one.evaluate((e) => e.open)), `${key} closes a question of ${path}`);
      await phone.keyboard.press("Tab");
    }
  }

  // One main button: the same height, sides and text on every page that has one.
  for (const [path, name] of [["/", "Plan a round"], ["/product", "Plan a round"], ["/use-cases/coding-contests", "Plan a contest"],
    ["/about", "Plan a round"], ["/pricing", "Get a quote"], ["/contact", "Send message"], ["/security", "See assessment controls"]]) {
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    const buttons = page.locator('main [class*="MainButton"]').filter({ hasText: name });
    assert.ok(await buttons.count(), `${path} has its main button`);
    for (const one of await buttons.all()) {
      const shape = await one.evaluate((e) => { const s = getComputedStyle(e); return [Math.round(e.getBoundingClientRect().height), s.paddingLeft, s.fontSize, s.fontWeight].join(" "); });
      if (shape !== "48 22px 15px 500") wrong.push(`${path}: the button "${name}" is ${shape}, not 48 22px 15px 500`);
    }
  }

  // An unknown address and a page that fails look like the rest of the site.
  const lost = await page.goto(`${base}/not-a-page`, { waitUntil: "domcontentloaded" });
  assert.equal(lost.status(), 404);
  const light = (p) => p.evaluate(() => [getComputedStyle(document.querySelector("main")).backgroundColor, getComputedStyle(document.documentElement).colorScheme].join(" "));
  if ((await light(page)) !== "rgb(250, 250, 250) light") wrong.push(`the 404 page is ${await light(page)}`);
  await page.getByText("This page could not be found.").waitFor();
  for (const part of ["banner", "contentinfo"])
    if (!(await page.getByRole(part).count())) wrong.push(`the 404 page has no ${part}`);
  assert.equal(await page.locator('a[href*="/org"]').count(), 0, "no sign-in link of the console on a public page");

  const broken = await browser.newPage();
  await quiet(broken);
  await broken.addInitScript(() => { window.matchMedia = () => { throw new Error("made to fail"); }; });
  await broken.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await broken.getByText("Something went wrong.").waitFor();
  if ((await light(broken)) !== "rgb(250, 250, 250) light") wrong.push(`the error page is ${await light(broken)}`);

  assert.deepEqual(wrong, []);
  console.log(`PASS: layout of ${paths.length + 3} public pages at five widths, ${films.size} pause buttons beside their drawing`);
} catch (error) {
  // A step that stops the check does not hide what was found before it.
  if (wrong.length) console.error(wrong.join("\n"));
  throw error;
} finally {
  await browser.close();
}
