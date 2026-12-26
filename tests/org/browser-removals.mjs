// Production build, mocked API only. Removing a student, a problem of a contest,
// a problem or a version: the dialog says who or what, the keyboard is enough,
// one press is one request, and a refusal keeps its reason and can be retried.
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
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(message);
}

const longTitle =
  "Minimum Number of Rotations Needed to Make Every Circular Shift of a String Lexicographically Smallest";
const version = (n) => ({
  uid: `v${n}`,
  version: n,
  judge_kind: "cxxprobe",
  time_limit_ms: 1000,
  memory_limit_mb: 256,
  notes: "",
  created_at: "2026-11-01T10:00:00Z",
});

/** What the mocked server holds; a removal that succeeds changes it. */
function world() {
  return {
    students: ["Asha Verma", "Bharat Iyer", "Chitra Das"].map((name, i) => ({
      uid: `s${i}`,
      username: `login${i}`,
      display_name: name,
      email: `a-rather-long-address-without-any-space-to-break-at-${i}@students.example.test`,
      status: "active",
      college: "Test College",
      branch: "",
      graduation_year: null,
      contests_entered: 1,
      problems_solved: 0,
      contests: [],
    })),
    contestProblems: ["A", "B"].map((label, i) => ({
      uid: `cp${i}`,
      label,
      title: i === 0 ? longTitle : "Second problem",
      score: 100,
      position: i,
      judge_kind: "cxxprobe",
      time_limit_ms: 1000,
      memory_limit_mb: 256,
    })),
    problems: [
      { uid: "p0", title: longTitle, slug: "rotations", tags: [], versions: [version(2), version(1)] },
      { uid: "p1", title: "Second problem", slug: "second", tags: [], versions: [] },
    ],
  };
}

const drop = (list, uid) => {
  const at = list.findIndex((row) => row.uid === uid);
  if (at >= 0) list.splice(at, 1);
};

const targets = [
  {
    name: "student",
    path: "/org/participants",
    ready: async (page) =>
      page.getByRole("button", { name: "Show details for Bharat Iyer" }).click(),
    trigger: (page) => page.getByRole("button", { name: "Remove Bharat Iyer", exact: true }),
    says: [/^Remove Bharat Iyer\?/, /login1/, /break-at-1@students\.example\.test/, /deleted/, /disabled/, /cannot be undone/],
    confirm: "Remove student",
    request: "/api/org/students/s1",
    remove: (w) => drop(w.students, "s1"),
    refusal: "that is a staff account, not a student",
    focusAfter: /Chitra Das/,
  },
  {
    name: "contest problem",
    path: "/org/contests/c#problems",
    trigger: (page) => page.getByRole("button", { name: "Remove problem A", exact: true }),
    says: [new RegExp(`^Remove problem A, ${longTitle}\\?`), /Winter Round/, /add it again/, /refuses/],
    confirm: "Remove problem",
    request: "/api/org/contests/c/problems/cp0",
    remove: (w) => drop(w.contestProblems, "cp0"),
    refusal: "3 submission(s) already exist for A, removing it would orphan them",
    focusAfter: /^1 problem$/,
  },
  {
    name: "problem",
    path: "/org/problems",
    trigger: (page) => page.getByRole("button", { name: `Delete “${longTitle}”`, exact: true }),
    says: [new RegExp(`^Delete “${longTitle}”\\?`), /2 versions/, /refuses/, /cannot be undone/],
    confirm: "Delete problem",
    request: "/api/org/problems/p0",
    remove: (w) => drop(w.problems, "p0"),
    refusal: "used by Winter Round, remove it from those contests first",
    focusAfter: /^Second problem/,
  },
  {
    name: "version",
    path: "/org/problems",
    trigger: (page) => page.getByRole("button", { name: "Delete v2", exact: true }),
    says: [new RegExp(`^Delete v2 of “${longTitle}”\\?`), /refuses/, /cannot be undone/],
    confirm: "Delete version",
    request: "/api/org/problems/p0/versions/v2",
    remove: (w) => drop(w.problems[0].versions, "v2"),
    refusal: "v2 is used by Winter Round, remove it from the contest first",
    focusAfter: /^v1/,
  },
];

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

async function scenario(target, run, view = { viewport: { width: 1440, height: 900 } }) {
  const context = await browser.newContext(view);
  await context.addCookies([
    {
      name: "ams_session",
      value: `test.${Math.floor(Date.now() / 1000) + 3600}.test`,
      url: base,
    },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  recordPageErrors(page, errors);
  const state = { world: world(), deletes: [], answer: null };
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const reply = (data, status = 200) =>
      route
        .fulfill({ status, contentType: "application/json", body: JSON.stringify(data) })
        .catch(() => {});
    if (request.method() === "DELETE") {
      state.deletes.push(path);
      return state.answer({
        reply,
        done: () => {
          target.remove(state.world);
          return route.fulfill({ status: 204 }).catch(() => {});
        },
        abort: () => route.abort("failed").catch(() => {}),
      });
    }
    if (request.method() !== "GET") {
      errors.push(`Unexpected write ${path}`);
      return reply({ error: "Unexpected write" }, 500);
    }
    const w = state.world;
    if (path === "/api/auth/me") return reply({ role: "admin" });
    if (path === "/api/org/problems") return reply(w.problems);
    if (path === "/api/org/students") return reply(w.students);
    if (path === "/api/org/students/facets")
      return reply({ total: w.students.length, colleges: [], branches: [], graduation_years: [] });
    if (path.endsWith("/history")) return reply({ contests: [], submissions: [], topics: [] });
    if (path === "/api/org/contests/c")
      return reply({
        uid: "c",
        title: "Winter Round",
        status: "scheduled",
        starts_at: "2027-01-01T10:00:00Z",
        ends_at: "2027-01-01T13:00:00Z",
        invite_code: "TEST",
        is_practice: false,
        frozen: false,
        problems: w.contestProblems,
      });
    if (path.endsWith("/submissions/summary")) return reply({ total: 0, pending: 0, verdicts: {} });
    return reply([]);
  });
  try {
    await page.goto(base + target.path);
    await target.ready?.(page);
    const trigger = target.trigger(page);
    await trigger.waitFor();
    await run({ page, state, trigger, dialog: page.getByRole("dialog") });
    assert.deepEqual(errors, []);
    console.log(`PASS ${target.name}: ${run.name}`);
  } finally {
    await context.close();
  }
}

const focused = (locator) => locator.evaluate((node) => node === document.activeElement);

try {
  for (const target of targets) {
    const words = async (dialog) => {
      const text = (await dialog.innerText()).trim();
      for (const part of target.says) assert.match(text, part);
    };

    await scenario(target, async function namesItAndCancels({ page, state, trigger, dialog }) {
      for (const leave of [
        () => page.keyboard.press("Escape"),
        () => page.keyboard.press("Enter"),
        () => dialog.getByRole("button", { name: "Cancel", exact: true }).click(),
      ]) {
        await trigger.click();
        await dialog.waitFor();
        await words(dialog);
        assert(await dialog.evaluate((n) => n.scrollWidth <= n.clientWidth), "nothing is cut off");
        assert(
          await focused(dialog.getByRole("button", { name: "Cancel", exact: true })),
          "the dialog starts on Cancel",
        );
        await leave();
        await dialog.waitFor({ state: "detached" });
        await until(() => focused(trigger), "focus returns to the button");
      }
      assert.deepEqual(state.deletes, [], "leaving the dialog sends nothing");
    });

    await scenario(target, async function sendsOneRequestByKeyboard({ page, state, trigger, dialog }) {
      const slow = Promise.withResolvers();
      state.answer = async ({ done }) => {
        await slow.promise;
        return done();
      };
      const bin = await trigger.elementHandle();
      const places = () =>
        page.locator("main button").evaluateAll((all) =>
          all.map((b) => {
            const { x, y, width, height } = b.getBoundingClientRect();
            return [x, y + scrollY, width, height].map(Math.round).join(" ");
          }),
        );
      const before = await places();
      await trigger.focus();
      await page.keyboard.press("Enter");
      await dialog.waitFor();
      await page.keyboard.press("Tab");
      assert(await focused(dialog.getByRole("button", { name: target.confirm, exact: true })));
      // A held key repeats, and it keeps repeating on whatever has the focus next.
      for (let i = 0; i < 6; i++) await page.keyboard.down("Enter");
      await page.keyboard.up("Enter");
      await until(() => state.deletes.length > 0, "the request leaves");
      await page.keyboard.press("Escape");
      const running = target.name.startsWith("student") || target.name.startsWith("contest") ? "Removing" : "Deleting";
      assert.equal(await bin.innerText(), `${running}…`, "the words say that it runs");
      assert.match(await bin.getAttribute("aria-label"), new RegExp(`^${running} `), "so does the name");
      assert.deepEqual(await places(), before, "no button moves for the words");
      await bin.dblclick({ force: true });
      assert.equal(await dialog.count(), 0, "locked while the request runs");
      assert.equal(await bin.getAttribute("aria-disabled"), "true");
      assert(await focused(bin), "focus stays on the button while it runs");
      slow.resolve();
      await bin.waitForElementState("hidden");
      assert.deepEqual(state.deletes, [target.request]);
      const place = await page.evaluate(() =>
        document.activeElement === document.body ? "" : document.activeElement.innerText.trim(),
      );
      assert.match(place, target.focusAfter, "focus has a place to go on from");
    });

    await scenario(target, async function keepsTheReasonAndRetries({ page, state, trigger, dialog }) {
      const press = async () => {
        await trigger.click();
        await dialog.getByRole("button", { name: target.confirm, exact: true }).click();
      };
      const place = async () => Math.round((await trigger.boundingBox()).x);
      const x = await place();
      state.answer = ({ reply }) => reply({ error: target.refusal }, 409);
      await press();
      await page.getByRole("alert").getByText(target.refusal).waitFor();
      assert.equal(await place(), x, "the reason does not push the button away");
      await until(() => focused(trigger), "focus is still on the button");
      state.answer = ({ abort }) => abort();
      await press();
      await page.getByRole("alert").getByText(/No answer from the server/).waitFor();
      assert.equal(await page.getByText(target.refusal).count(), 0, "one reason at a time");
      state.answer = ({ done }) => done();
      await press();
      await trigger.waitFor({ state: "detached" });
      assert.equal(await page.getByText(/No answer from the server/).count(), 0);
      assert.deepEqual(state.deletes, Array(3).fill(target.request));
    });

    await scenario(target, async function survivesAnyAnswer({ page, state, trigger, dialog }) {
      for (const answer of [null, { error: { code: 7 } }, ["no"]]) {
        state.answer = ({ reply }) => reply(answer, 500);
        await trigger.click();
        await dialog.getByRole("button", { name: target.confirm, exact: true }).click();
        await page.getByRole("alert").getByText("The server refused this. Try again.").waitFor();
        assert.equal(await trigger.getAttribute("aria-disabled"), "false", "free again");
      }
      assert.equal(state.deletes.length, 3);
    });

    await scenario(target, async function findsItAlreadyGone({ page, state, trigger, dialog }) {
      // Somebody else removed it after this page was read.
      state.answer = ({ reply }) => {
        target.remove(state.world);
        return reply({ error: "not found" }, 404);
      };
      await trigger.click();
      await dialog.getByRole("button", { name: target.confirm, exact: true }).click();
      await trigger.waitFor({ state: "detached" });
      assert.equal(state.deletes.length, 1);
      assert.notEqual(await page.evaluate(() => document.activeElement.tagName), "BODY");
    });
  }

  const inContest = targets.find((target) => target.name === "contest problem");
  await scenario(inContest, async function doubleClickIsNoAnswer({ page, state, trigger, dialog }) {
    const confirm = dialog.getByRole("button", { name: inContest.confirm, exact: true });
    await trigger.click();
    const { x, y } = await confirm.boundingBox();
    await page.keyboard.press("Escape");
    // The worst place for the bin: right under the red button.
    await trigger.evaluate(
      (node, at) => (node.style.cssText = `position:fixed;left:${at.x}px;top:${at.y}px`),
      { x: x + 10, y: y + 5 },
    );
    await trigger.dblclick();
    await page.waitForTimeout(300);
    assert.deepEqual(state.deletes, [], "the second click does not confirm");
    assert.equal(await dialog.count(), 1, "the question is still there");
  });

  // The place where a page brings the bin under the red button by scrolling.
  const underRed = async (trigger, dialog, confirm) => {
    await trigger.evaluate((node) => node.click());
    const { x, y } = await dialog.getByRole("button", { name: confirm, exact: true }).boundingBox();
    await dialog.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await trigger.evaluate(
      (node, at) => (node.style.cssText = `position:fixed;left:${at.x}px;top:${at.y}px`),
      { x: x + 10, y },
    );
    return { x: x + 30, y: y + 15 };
  };
  for (const target of targets)
    await scenario(
      target,
      async function takesTwoTapsAsOne({ page, state, trigger, dialog }) {
        state.answer = ({ done }) => done();
        const at = await underRed(trigger, dialog, target.confirm);
        // More taps in one go, each at a slightly different place.
        for (const by of [0, 6, -5, 4]) {
          await page.touchscreen.tap(at.x + by, at.y + by);
          await page.waitForTimeout(100);
        }
        await page.waitForTimeout(200);
        assert.deepEqual(state.deletes, [], "no tap of the row confirms");
        assert.equal(await dialog.count(), 1, "the question is still there");
        await page.waitForTimeout(500);
        await page.touchscreen.tap(at.x, at.y);
        await until(() => state.deletes.length === 1, "a tap after reading counts");
      },
      phone,
    );

  await scenario(inContest, async function keepsTheQuestionAfterADoubleClick({ page, state, trigger, dialog }) {
    await trigger.dblclick();
    await page.waitForTimeout(300);
    assert.equal(await dialog.count(), 1, "the second click is no answer beside the dialog either");
    assert(
      await focused(dialog.getByRole("button", { name: "Cancel", exact: true })),
      "and the keyboard is still in the dialog",
    );
    await page.mouse.click(5, 5);
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(state.deletes, []);
  });

  await scenario(inContest, async function answersAtOnceWithoutAPointer({ page, state, trigger, dialog }) {
    state.answer = ({ reply }) => reply({ error: inContest.refusal }, 409);
    const red = dialog.getByRole("button", { name: inContest.confirm, exact: true });
    await underRed(trigger, dialog, inContest.confirm);
    const ways = [
      () => red.evaluate((node) => node.click()),
      () => page.keyboard.press("Tab").then(() => page.keyboard.press("Enter")),
      () => page.keyboard.press("Tab").then(() => page.keyboard.press("Space")),
    ];
    for (const [i, answer] of ways.entries()) {
      await trigger.click();
      await answer();
      await until(() => state.deletes.length === i + 1, `answer ${i + 1} counts`);
      await until(async () => (await trigger.getAttribute("aria-disabled")) === "false", "free again");
    }
  });

  await scenario(inContest, async function keepsTheButtonsOnOneLine({ page, state, trigger, dialog }) {
    await page.setViewportSize({ width: 390, height: 844 });
    const lines = () =>
      trigger.evaluate(
        (node) =>
          new Set([...node.closest("td").querySelectorAll("button")].map((b) => b.getBoundingClientRect().top)).size,
      );
    assert.equal(await lines(), 1, "beside each other in a narrow window");
    state.answer = ({ reply }) => reply({ error: inContest.refusal }, 409);
    await trigger.click();
    await dialog.getByRole("button", { name: inContest.confirm, exact: true }).click();
    await page.getByRole("alert").getByText(inContest.refusal).waitFor();
    assert.equal(await lines(), 1, "and with a reason below them");
  });

  await scenario(inContest, async function closesWhenTheRowLeaves({ page, state, trigger, dialog }) {
    await trigger.click();
    await dialog.waitFor();
    inContest.remove(state.world);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await dialog.waitFor({ state: "detached" });
    assert.match(await page.evaluate(() => document.activeElement.innerText), inContest.focusAfter);
    assert.equal(
      await page.evaluate(() => document.body.style.overflow),
      "",
      "the page scrolls again",
    );
    assert.deepEqual(state.deletes, []);
  });
} finally {
  await browser.close();
}
