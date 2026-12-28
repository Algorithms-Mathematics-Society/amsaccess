// Layout of every public page, measured in the browser. Each rule is one that a
// visitor would see broken: a page that scrolls sideways, or a page that starts at
// another left edge than the logo above it.
import assert from "node:assert/strict";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const browser = await chromium.launch({
  args: ["--no-sandbox"],
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
});
const wrong = [];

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

  // The guides have a wider frame than the header, so on a wide screen they start further left.
  if (!(path.startsWith("/docs") && width > 1208)) {
    const logo = [...document.querySelectorAll("header a svg")].find((e) => e.checkVisibility() && box(e).width > 1);
    const words = [...document.querySelectorAll("main :is(h1,h2,h3,p,li,dt,summary), aside a")]
      .filter((e) => shown(e) && !inside(e, /auto|scroll/));
    const first = Math.min(...words.map((e) => box(e).left)), edge = logo && box(logo).left;
    if (!logo) out.push("no logo found to compare with");
    else if (!(Math.abs(first - edge) <= 1)) out.push(`the page starts at ${Math.round(first)} px, its logo at ${Math.round(edge)} px`);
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
  assert.deepEqual(wrong, []);
  console.log(`PASS: layout of ${paths.length + 3} public pages at five widths`);
} finally {
  await browser.close();
}
