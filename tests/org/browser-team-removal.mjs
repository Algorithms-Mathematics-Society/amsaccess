// Production build, mocked API only. Taking a person off a team names both and
// asks first; one press is one request, and the keyboard is enough.
import assert from "node:assert/strict";
import { recordPageErrors } from "./page-errors.mjs";

const playwright = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.BROWSER_ENGINE || "chromium";
const base = process.env.ORG_TEST_URL || "http://localhost:3124";
const contest = "3fbf9cee-8b6e-4872-947f-c52b46bb572e";
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const member = (n, name) => ({
  user_uid: uid(n),
  username: `m${n}`,
  display_name: name,
  seed_rank: n,
  part_label: null,
  assigned_by: null,
});
const team = (n, name, members) => ({
  uid: uid(100 + n),
  number: n,
  name,
  revision: 0,
  votes: 0,
  submitted_revision: null,
  submitted_by: null,
  members,
  last_result: null,
});
const round = {
  uid: uid(77),
  team_size: 2,
  integration_score: 100,
  selection_opens_at: "2027-01-01T10:00:00+00:00",
  discussion_seconds: 120,
  allocation_locks_at: "2027-01-01T10:15:00+00:00",
  allocation_locked_at: null,
  submit_deadline: "2027-01-01T13:00:00+00:00",
  seeded_at: "2026-11-30T12:00:00+00:00",
  published_at: null,
  rank_sum_spread: 0,
  project: { uid: uid(55), slug: "r2", name: "R2 synthetic" },
  parts: [{ label: "1" }, { label: "2" }],
};
const removal = `/api/org/contests/${contest}/team-round/teams/${uid(101)}/members/${uid(2)}`;

const browser = await playwright[engine].launch({
  headless: true,
  ...(engine === "chromium"
    ? {
        args: ["--no-sandbox"],
        executablePath: process.env.CHROMIUM_PATH || process.env.PLAYWRIGHT_EXECUTABLE_PATH,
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
const focused = (locator) => locator.evaluate((node) => node === document.activeElement);

async function scenario(name, run) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([
    {
      name: "ams_session",
      value: `synthetic.${Math.floor(Date.now() / 1000) + 3600}.synthetic`,
      url: base,
    },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  recordPageErrors(page, errors);
  const teams = [
    team(1, "Hercules", [member(1, "Asha Verma"), member(2, "Bharat Iyer")]),
    team(2, "Atlas", [member(3, "Chitra Das"), member(4, "Dev Rao")]),
  ];
  const state = { deletes: [], answer: ({ reply }) => reply({}), leave: () => teams[0].members.splice(1, 1) };
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const reply = (data, status = 200) =>
      route
        .fulfill({ status, contentType: "application/json", body: JSON.stringify(data) })
        .catch(() => {});
    if (route.request().method() === "DELETE") {
      state.deletes.push(path);
      return state.answer({ reply, abort: () => route.abort("failed") });
    }
    if (route.request().method() !== "GET") {
      errors.push(`Unexpected write ${path}`);
      return reply({ error: "Unexpected write" }, 500);
    }
    if (path === "/api/auth/me") return reply({ role: "admin" });
    if (path === `/api/org/contests/${contest}`)
      return reply({
        uid: contest,
        title: "Team round",
        status: "draft",
        starts_at: "2027-01-01T10:00:00Z",
        ends_at: "2027-01-01T13:30:00Z",
        is_practice: false,
        problems: [],
        frozen: false,
      });
    if (path.endsWith("/submissions/summary")) return reply({ total: 0, pending: 0, verdicts: {} });
    if (path.endsWith("/team-round")) return reply(round);
    if (path.endsWith("/team-round/teams")) return reply(teams);
    return reply([]);
  });
  try {
    await page.goto(`${base}/org/contests/${contest}#team-round`);
    const button = page.getByRole("button", { name: "Remove Bharat Iyer from Hercules", exact: true });
    await button.waitFor();
    await page.waitForLoadState("networkidle");
    await run({ page, state, button, dialog: page.getByRole("dialog") });
    assert.deepEqual(errors, []);
    console.log(`PASS team removal: ${name}`);
  } finally {
    await context.close();
  }
}

try {
  await scenario("names both, starts on Cancel, Escape sends nothing", async ({ page, state, button, dialog }) => {
    for (const key of ["Escape", "Enter"]) {
      await button.click();
      await dialog.waitFor({ timeout: 3000 });
      const text = await dialog.innerText();
      assert.match(text, /^Take Bharat Iyer off Hercules\?/);
      assert.match(text, /stay in this contest, on no team/);
      assert.match(text, /add them again/);
      assert.match(text, /rank here can change/);
      assert(await focused(dialog.getByRole("button", { name: "Cancel", exact: true })));
      await page.keyboard.press(key);
      await dialog.waitFor({ state: "detached" });
      await until(() => focused(button), "focus returns to the button");
    }
    assert.deepEqual(state.deletes, []);
  });

  await scenario("keyboard only, one request, focus on the team", async ({ page, state, button, dialog }) => {
    const slow = Promise.withResolvers();
    state.answer = async ({ reply }) => {
      await slow.promise;
      state.leave();
      return reply({ uid: uid(101) });
    };
    await button.focus();
    await page.keyboard.press("Enter");
    await dialog.waitFor({ timeout: 3000 });
    await page.keyboard.press("Tab");
    for (let i = 0; i < 6; i++) await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await until(() => state.deletes.length > 0, "the request leaves");
    await page.keyboard.press("Escape");
    await button.dblclick({ force: true });
    assert.equal(await dialog.count(), 0, "locked while the request runs");
    slow.resolve();
    await button.waitFor({ state: "detached" });
    await until(
      () => page.evaluate(() => /^Hercules/.test(document.activeElement.innerText) && document.activeElement.tagName === "H4"),
      "focus goes on from the team",
    );
    assert.deepEqual(state.deletes, [removal]);
  });

  await scenario("a refusal stays, trying again works", async ({ page, state, button, dialog }) => {
    const press = async () => {
      await button.click();
      await dialog.getByRole("button", { name: "Take off team", exact: true }).click();
    };
    const reason = "a part has already been claimed, so the roster is frozen";
    state.answer = ({ reply }) => reply({ error: reason }, 409);
    await press();
    await page.getByRole("alert").getByText(reason).waitFor();
    await until(() => focused(button), "focus is still on the button");
    // Somebody else took them off in the meantime.
    state.answer = ({ reply }) => {
      state.leave();
      return reply({ error: "member not found" }, 404);
    };
    await press();
    await button.waitFor({ state: "detached" });
    assert.equal(state.deletes.length, 2);
  });
} finally {
  await browser.close();
}
