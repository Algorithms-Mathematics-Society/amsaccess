// What the exam app records, as staff see it. Made-up people; every request is
// answered here, nothing reaches a server.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.ORG_TEST_URL || "http://localhost:3140";
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--no-sandbox"],
});
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
await context.addCookies([
  { name: "ams_session", value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`, url: base },
]);
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => {
  errors.push(`dialog: ${d.message()}`);
  void d.dismiss();
});
const until = async (check, what) => {
  for (let i = 0; i < 400; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Not reached: ${what}`);
};
const fits = () =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

const contestUid = "33333333-3333-4333-8333-333333333333";
const studentUid = "44444444-4444-4444-8444-444444444444";
const t0 = Date.parse("2026-12-20T04:00:00Z");
const at = (seconds) => new Date(t0 + seconds * 1000).toISOString();
const HOSTILE = `<img src=x onerror="window.__ran=1"><script>window.__ran=1</script>`;

// The room: everybody has entries, and the app fills the help list.
let count = 5;
// Only from a server that sends it.
let openNow = false;
let gate = false;
const remote = (seconds, still_open) => [
  { kind: "remote_session_started", severity: "critical", started_at: at(seconds), still_open },
];
const sessions = () =>
  Array.from({ length: 5000 }, (_, i) => ({
    uid: `s${i}`,
    user_uid: `u${i}`,
    login_id: `sample-${i}`,
    display_name: `Sample ${i}`,
    status: "active",
    started_at: at(i === 7 ? 1500 : 5),
    last_seen_at: at(100),
    violation_count: count,
    resume_count: i === 3 ? 1 : 0,
    idle_seconds: 1,
    resume_pending: false,
    has_entry_photo: i !== 9,
    has_exit_photo: false,
    entry_photo_at: null,
    exit_photo_at: null,
    ...(openNow && {
      open_now: i === 12 ? remote(1400, true) : i === 13 ? remote(1200, false) : null,
    }),
  }));
const incident = (uid, category, message, who, seconds) => ({
  uid,
  category,
  message,
  contact: "",
  status: "open",
  created_at: at(seconds),
  display_name: `Sample ${who}`,
  login_id: `sample-${who}`,
});
let incidents = [
  ...Array.from({ length: 220 }, (_, k) =>
    incident(`mic${k}`, "media_toggle_off", "Microphone turned off by contestant", k % 6, 1000 + k),
  ),
  incident("program", "blocked_app_started", "TeamViewer.exe, TeamViewer.exe", 20, 1500),
  incident("seen", "other", `My screen is black ${HOSTILE}`, 30, 1300),
  incident("hidden", "other", "I have waited longest", 31, 10),
];
// As today's server does: open ones first, newest first, cut at 200.
const served = () =>
  [...incidents]
    .sort(
      (a, b) =>
        Number(a.status === "resolved") - Number(b.status === "resolved") ||
        Date.parse(b.created_at) - Date.parse(a.created_at),
    )
    .slice(0, 200);

const flag = (n, seconds, kind, detail, has_image = false) => ({
  uid: `55555555-5555-4555-8555-${String(n).padStart(12, "0")}`,
  kind,
  detail,
  created_at: at(seconds),
  has_image,
});
const flags = [
  ...Array.from({ length: 1700 }, (_, i) =>
    flag(i, 100 + i * 2, i % 2 ? "clipboard_paste" : "clipboard_copy", i % 2 ? "Internal paste" : "Editor copy"),
  ),
  ...Array.from({ length: 297 }, (_, i) =>
    flag(5000 + i, 4000 + i * 2, "object_suspected", "possible cell phone in frame", true),
  ),
  flag(9001, 5000, "program_in_front", `x was in front. [ams1 id=aaaaaaaa episode=bbbbbbbbbbbb state=start at=${at(5000)} program=${encodeURIComponent(HOSTILE)} category=other place=front]`),
  flag(9002, 5100, `kind_nobody_knows_${HOSTILE}`, HOSTILE),
  flag(9003, 5200, "presence_unavailable", "camera"),
  flag(9004, 5300, "media_initial_state", "camera on, microphone off"),
  // A note with a picture: away for one second.
  flag(9005, 5400, "focus_resumed", "away 1s", true),
];
// Opened 45 minutes after its session began, left after 4 minutes with the camera
// off at the end, and opened once more 79 minutes later. The second visit has
// the lower photo numbers, as the server returns them.
const told = (n, seconds, kind, fields) =>
  flag(n, seconds, kind, `Told. [ams1 id=${n} at=${at(seconds)} ${fields}]`);
const reopened = {
  contest_uid: "77777777-7777-4777-8777-777777777777",
  contest_title: "Reopened practice",
  starts_at: at(0),
  session_uid: "88888888-8888-4888-8888-888888888888",
  session_status: "submitted",
  started_at: at(0),
  ended_at: at(7902),
  violation_count: 0,
  flags: [
    told(9101, 2854, "check_unavailable", "run=bbbbbb episode=e1 state=start check=camera reason=switched_off"),
    told(9102, 2940, "check_unavailable", "run=bbbbbb episode=e1 state=end check=camera reason=switched_off"),
    told(9103, 2940, "check_coverage", "run=bbbbbb checks=camera:151/237,face:151/237,phone:142/237,photos:120/237 final=yes"),
    told(9104, 7900, "check_coverage", "run=cccccc checks=camera:200/200,face:200/200,phone:200/200,photos:200/200 final=yes"),
  ],
  photos: [["entry", 7701], ["interval", 7820], ["interval", 2830]].map(([kind, seconds], i) => ({
    uid: `r${i}`,
    kind,
    sequence: i,
    captured_at: at(seconds),
    available: true,
  })),
  incidents: [],
};
let reopenedToo = false;
const posts = [];
let running = 0,
  most = 0,
  refuse = false,
  imageReads = 0;
await page.route("**/*", async (route) => {
  const req = route.request(),
    url = new URL(req.url()),
    p = url.pathname;
  if (url.origin !== base) return route.abort();
  if (!p.startsWith("/api/")) return route.continue();
  const ok = (data) =>
    route
      .fulfill({ contentType: "application/json", body: JSON.stringify(data) })
      .catch(() => {});
  if (p === "/api/auth/me") return ok({ role: "admin", uid: "staff" });
  if (p === "/api/org/support") return ok({ items: [], has_more: false });
  if (p === `/api/org/contests/${contestUid}`)
    return ok({
      uid: contestUid,
      title: "Sample contest",
      status: "running",
      starts_at: at(0),
      ends_at: "2099-01-01T00:00:00Z",
      is_practice: false,
      problems: [],
      frozen: false,
    });
  if (p.endsWith("/submissions/summary")) return ok({ total: 0, pending: 0, verdicts: {} });
  if (p.includes("/flag/") || p.includes("/photo")) {
    if (p.includes("/flag/")) imageReads++;
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"/>',
    });
  }
  if (p === `/api/org/students/${studentUid}/invigilation`)
    return ok([
      {
        contest_uid: contestUid,
        contest_title: "Sample round",
        starts_at: at(0),
        session_uid: "66666666-6666-4666-8666-666666666666",
        session_status: "submitted",
        started_at: at(0),
        ended_at: at(7200),
        violation_count: 2000,
        flags,
        photos: Array.from({ length: 60 }, (_, i) => ({
          uid: `p${i}`,
          kind: i ? "periodic" : "entry",
          sequence: i,
          captured_at: at(10 + i * 120),
          available: true,
        })),
        incidents: [],
      },
      ...(reopenedToo ? [reopened] : []),
    ]);
  if (p.endsWith("/profile"))
    return ok({
      uid: studentUid,
      handle: "sample",
      display_name: "Sample Person",
      email: "sample@example.test",
      mailable: true,
      status: "active",
      college: "",
      branch: "",
      graduation_year: null,
      linkedin_url: "",
      github_url: "",
      has_resume_file: false,
      phone: "",
      location: "",
      external_ref: "",
      notes: "",
      created_at: at(0),
      contests_entered: 1,
      problems_solved: 0,
      submissions_total: 0,
      accepted_total: 0,
      contests: [],
      submissions: [],
      tags: [],
      verdicts: [],
      activity: [],
    });
  if (p.endsWith("/invigilation")) {
    if (req.method() === "POST") {
      assert.equal(url.searchParams.get("action"), "resolve-incident");
      assert.equal(req.postData(), "{}");
      const uid = url.searchParams.get("uid");
      posts.push(uid);
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      if (refuse)
        return route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
      incidents = incidents.map((i) => (i.uid === uid ? { ...i, status: "resolved" } : i));
      return ok({ status: "resolved" });
    }
    const view = url.searchParams.get("view");
    if (view === "readiness" && gate)
      return ok([
        {
          uid: "gate",
          device_fingerprint: "sample-device",
          os_name: "__proto__",
          app_version: "6.0.1",
          passed: false,
          failed_checks: ["__proto__", "constructor"],
          unsupported_checks: ["__proto__"],
          failed_details: {},
          display_name: "Sample 40",
          created_at: at(1),
        },
      ]);
    return ok(view === "sessions" ? sessions() : view === "incidents" ? served() : []);
  }
  return ok([]);
});

try {
  await page.goto(`${base}/org/contests/${contestUid}#invigilation`);
  const list = page.getByRole("list", { name: "Issues waiting on staff" });
  await list.waitFor();
  const cards = () => list.getByRole("listitem").allInnerTexts();
  await until(async () => (await cards()).length === 2, "one request and one open program");
  const [first, second] = await cards();
  assert.match(first, /My screen is black <img/, "a person comes first, as plain text");
  assert.match(second, /TeamViewer was open when the app last reported/);
  const help = page
    .getByRole("region", { name: "Live contest status" })
    .getByRole("button")
    .filter({ hasText: "Help requests open" });
  assert.match(await help.innerText(), /\n1\+\nPrograms still open: 1$/);
  await page.getByText(/An older request for help may be missing/).waitFor();
  assert(await fits(), "no sideways page at 390 px");
  console.log("PASS: a real request stands above 198 reports of the app, and the cut list says so");

  // Counts of 5,000 sittings rise. Nobody is called.
  const bell = page.getByRole("button", { name: /^Open notifications,/ });
  assert.match(await bell.getAttribute("aria-label"), /, 2 awaiting/);
  count = 9;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByText("9 entries recorded").first().waitFor();
  await page.waitForTimeout(300);
  assert.equal(await page.locator("[data-notification-preview]").count(), 0);
  assert.match(await bell.getAttribute("aria-label"), /, 2 awaiting/);
  console.log("PASS: 5,000 rising counts make no pop-up and no number on the bell");

  // A program that opens calls staff once. The app files its list again after
  // every change; microphone clicks call nobody.
  const poll = () => page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const preview = page.locator("[data-notification-preview]");
  const earlier = incidents;
  incidents = [
    ...incidents,
    incident("mic-new", "media_toggle_off", "Microphone turned off by contestant", 21, 1590),
    incident("program-new", "blocked_app_started", "obs64.exe", 21, 1600),
  ];
  await poll();
  await preview.waitFor();
  assert.match(await preview.innerText(), /^Program still open\nSample 21\n/);
  assert.match(await bell.getAttribute("aria-label"), /, 3 awaiting/);
  assert.match(await help.innerText(), /\n1\+\nPrograms still open: 2$/);
  await preview.getByRole("button", { name: /^Dismiss/ }).click();
  incidents = [
    ...incidents.map((i) => (i.uid === "program-new" ? { ...i, created_at: at(1599) } : i)),
    incident("program-end", "blocked_app_resolved", "obs64.exe", 21, 1610),
    incident("program-again", "blocked_app_started", "obs64.exe, obs64.exe", 21, 1611),
  ];
  await poll();
  await until(
    async () => (await cards()).length === 3 && /, 3 awaiting/.test(await bell.getAttribute("aria-label")),
    "still one card and one call",
  );
  await page.waitForTimeout(300);
  assert.equal(await preview.count(), 0, "the same program calls once");
  await bell.click();
  const drawer = page.getByRole("dialog", { name: "Notifications" });
  await drawer.getByRole("tab", { name: "Help 3" }).click();
  const calls = await drawer.getByRole("listitem").allInnerTexts();
  assert.match(calls[0], /Help request/, "a person comes first here too");
  assert(calls.slice(1).every((text) => /Program still open/.test(text)));
  await page.keyboard.press("Escape");
  incidents = earlier;
  await poll();
  await until(async () => (await cards()).length === 2, "back to one request and one program");
  console.log("PASS: a program that opens calls staff once per person, a microphone click never");

  // Filters answer simple questions about the room.
  const filters = page.getByRole("group", { name: "Show sessions" });
  await filters.getByRole("button", { name: "Reopened 1" }).focus();
  await page.keyboard.press("Enter");
  await page.getByText("sample-3", { exact: true }).waitFor();
  assert.equal(await page.getByText("9 entries recorded").count(), 1);
  await filters.getByRole("button", { name: "No entry photo 1" }).click();
  await page.getByText("sample-9", { exact: true }).waitFor();
  await filters.getByRole("button", { name: "All 5,000" }).click();
  await page.getByText("started 25 min late", { exact: true }).waitFor();
  console.log("PASS: filters by keyboard and by touch, late start shown");

  // A remote desktop that is connected now. Nothing of it from an older server.
  const live = page.locator("main");
  const notSent = live.getByText(/This server does not send a connected remote desktop to this list/);
  await notSent.waitFor();
  assert.equal(await live.getByText(/^remote desktop/i).count(), 0);
  openNow = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await until(async () => (await cards()).length === 3, "the remote desktop is listed");
  assert.equal(await notSent.count(), 0);
  const remoteCard = list.getByRole("listitem").nth(1);
  assert.match(await remoteCard.innerText(), /^Remote desktop\n[^]*Sample 12[^]*No end was reported/);
  assert.equal(await remoteCard.getByRole("button", { name: /resolved/ }).count(), 0, "staff cannot close it");
  await filters.getByRole("button", { name: "Remote desktop 1" }).click();
  await page.getByText(/^remote desktop since /).waitFor();
  assert.equal(await preview.count(), 0);
  assert(await fits(), "no sideways page at 390 px");
  await filters.getByRole("button", { name: "All 5,000" }).click();
  await page.getByText(/^remote desktop from .*, end not known: the app was restarted$/).waitFor();
  openNow = false;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await until(async () => (await cards()).length === 2, "it leaves when the end arrives");
  assert.equal(await live.getByText(/^remote desktop/i).count(), 0);
  console.log("PASS: a connected remote desktop stands after people, and only when the server sends it");

  // A refusal stops the rest and is said.
  const clear = page.getByRole("button", { name: /^Clear the app’s reports/ });
  refuse = true;
  await clear.click();
  await page.getByRole("button", { name: "Clear the reports" }).click();
  await page.getByRole("alert").filter({ hasText: "198 could not be cleared" }).waitFor();
  assert(posts.length <= 2, "stops at the first refusal");
  refuse = false;
  posts.length = 0;
  await clear.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("dialog").getByText(/stay on each/).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(posts.length, 0, "Escape clears nothing");
  await clear.click();
  await page.getByRole("button", { name: "Clear the reports" }).click();
  await until(
    async () => (await cards()).some((text) => text.includes("I have waited longest")),
    "the request behind the reports appears",
  );
  // The hidden request can appear while the last few are still being sent.
  await until(() => posts.length >= 198, "every report of the app is cleared");
  assert.equal(posts.length, 198);
  assert.equal(new Set(posts).size, 198);
  assert(!posts.some((uid) => ["program", "seen", "hidden"].includes(uid)));
  assert(most <= 2, `at most two requests at a time, saw ${most}`);
  assert.match((await cards())[0], /I have waited longest/, "longest waiting first");
  console.log("PASS: clearing touches only the app's own reports and brings back the hidden request");

  // Names from a candidate's computer that every object has as well.
  gate = true;
  await page.reload();
  await list.getByText(/^Failed: proto, constructor$/).waitFor();
  await page.getByText(/^Failed: proto, constructor$/).nth(1).waitFor();
  console.log("PASS: a computer that reports __proto__ as a failed check breaks no page");

  // The profile of one person with 2,000 entries.
  await page.goto(`${base}/org/participants/${studentUid}`);
  const heading = page.getByRole("heading", { name: /^Worth reading, \d+$/ });
  await heading.waitFor();
  assert(await fits(), "no sideways page at 390 px");
  const worth = Number((await heading.innerText()).match(/\d+$/)[0]);
  assert(worth >= 2 && worth <= 4, `2,000 entries become a handful, got ${worth}`);
  const body = await page.locator("body").innerText();
  assert(!/Pasted from outside|Copied from the statement/.test(body), "own code accuses nobody");
  assert(!/violation|suspicio|risk/i.test(body));
  assert(!body.includes("[ams1"), "the machine part of the text is never shown");
  await page.getByText("What we could look at").waitFor();
  await page.getByText(/The server does not pass on every report about checks/).waitFor();
  await page.getByText("Could not look", { exact: true }).first().waitFor();
  assert(imageReads <= 6, `only the first and last picture are read, saw ${imageReads}`);
  const phone = page.getByRole("listitem").filter({ hasText: "looks like a phone" }).first();
  const pictures = phone.getByRole("list", { name: /^Pictures/ });
  assert.equal(await pictures.getByRole("listitem").count(), 2);
  // The whole picture, as large as the screen allows, by keyboard alone.
  const small = pictures.getByRole("button", { name: /^Enlarge: / }).first();
  const whole = (img) =>
    img.evaluate((el) => ({ fit: getComputedStyle(el).objectFit, width: el.clientWidth, height: el.clientHeight }));
  const before = await whole(small.getByRole("img"));
  assert.equal(before.fit, "contain");
  assert(before.width >= 230 && before.height >= 170, "large enough to look at in the list");
  const readsBefore = imageReads;
  await small.focus();
  await page.keyboard.press("Enter");
  const viewer = page.getByRole("dialog", { name: /looks like a phone.*, picture at/ });
  await viewer.waitFor();
  const large = await whole(viewer.getByRole("img"));
  assert.equal(large.fit, "contain");
  assert(large.width > before.width && large.height > 2 * before.height, "really larger");
  await viewer.getByText("1 of 297").waitFor();
  await page.keyboard.press("ArrowRight");
  await viewer.getByText("2 of 297").waitFor();
  await page.keyboard.press("ArrowLeft");
  await viewer.getByText("1 of 297").waitFor();
  assert(imageReads - readsBefore <= 3, "only the pictures that were opened are read");
  assert(await fits());
  await page.keyboard.press("Escape");
  await viewer.waitFor({ state: "detached" });
  assert(await small.evaluate((el) => el === document.activeElement), "focus returns to the picture");
  console.log("PASS: a flag picture opens whole and large with Enter, and Escape goes back to it");
  await phone.getByRole("button", { name: "Show all 297 pictures" }).focus();
  await page.keyboard.press("Enter");
  assert.equal(await pictures.getByRole("listitem").count(), 297);
  assert(await fits());
  const notes = page.locator("summary").filter({ hasText: /^Notes, / });
  await notes.focus();
  await page.keyboard.press("Enter");
  await page.getByText(/Not described yet/).waitFor();
  // Folded is not lost: the picture and the app's own words are still there.
  const aside = page.getByRole("listitem").filter({ hasText: /^The exam window was not in front/ });
  await aside.getByRole("button", { name: /^Enlarge: / }).waitFor();
  await page.locator("summary").filter({ hasText: /^Setup, / }).click();
  const state = page.getByRole("listitem").filter({ hasText: /^State of camera and microphone/ });
  await state.getByText("What the app wrote, 1 entry").click();
  await state.getByText("camera on, microphone off").waitFor();
  assert.equal(await page.evaluate(() => window.__ran), undefined, "app text is never page code");
  assert.equal(await page.locator("img[src='x']").count(), 0);
  assert(await fits());
  // A session that was opened more than once: the time in between is no hole.
  reopenedToo = true;
  await page.reload();
  const again = page.locator("div").filter({ has: page.getByRole("heading", { name: "Reopened practice" }) }).last().locator("..");
  await again.getByText("What we could look at").waitFor();
  const line = (label) => again.getByRole("listitem").filter({ hasText: new RegExp(`^${label}`) });
  const words = async (label) => (await line(label).innerText()).replace(/\s+/g, " ");
  assert.match(await words("Photos"), /^Photos No gaps 3 arrived\./);
  assert.match(await words("Photos"), /The app reported nothing until the exam was opened again: [^]*0:00 to 0:45/);
  assert.match(await words("Photos"), /The exam was not open, so no photo was due: [^]*0:49 to 2:08/);
  assert.equal(await line("Photos").count(), 1, "photos are told once");
  for (const label of ["Face", "Phone"])
    assert.match(await words(label), /Could not look [^]*: the camera was off, which the candidate may do\./);
  assert.match(await words("Camera"), /it was switched off, which the candidate may do/);
  assert(!/reason is not known|No photo for|no frame/.test(await again.innerText()));
  await again.getByText("not in the exam", { exact: true }).waitFor();
  const strip = await again.getByRole("img", { name: /^Candidate at/ }).evaluateAll((all) => all.map((img) => img.alt));
  assert.deepEqual(strip, ["Candidate at 0:47", "Candidate at Arrived", "Candidate at 2:10"]);
  assert(await fits());
  console.log("PASS: time in which the exam was not open is no photo gap, and a camera that was off is said to be off");
  assert.deepEqual(errors, []);
  console.log("PASS: 2,000 entries read as a handful at 390 px, hostile names stay text, folds work by keyboard");
} finally {
  await browser.close();
}
