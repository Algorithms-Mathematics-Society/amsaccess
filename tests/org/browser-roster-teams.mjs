// Production bundle, mocked API only. Never use real participant data or credentials.
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.ORG_TEST_URL || "http://127.0.0.1:3124";
const uid = "3fbf9cee-8b6e-4872-947f-c52b46bb572e";
const hercules = "11111111-1111-4111-8111-111111111111";
const atlas = "22222222-2222-4222-8222-222222222222";
const person = (n) => ({
  user_uid: `00000000-0000-4000-8000-00000000000${n}`,
  login_id: `p${n}`,
  display_name: `Person ${n}`,
  revoked: false,
  last_login_at: null,
  has_passphrase: true,
  email: `p${n}@example.test`,
  mail_status: "sent",
  college: "Test College",
  device_os: "Linux",
});
const roster = [person(1), person(2), person(3)];
const teams = () => [
  {
    uid: hercules,
    number: 1,
    name: "Hercules",
    members: [{ ...roster[0], username: "p1", part_label: null, absent: false }],
  },
  { uid: atlas, number: 2, name: "Atlas", members: [] },
];
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROMIUM_PATH || process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  args: ["--no-sandbox"],
});

async function open(teamRead, beforeMove) {
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
  });
  await context.addCookies([
    {
      name: "ams_session",
      value: `synthetic.${Math.floor(Date.now() / 1000) + 3600}.synthetic`,
      url: base,
    },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors = [];
  const moves = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (!u.pathname.startsWith("/api/")) return route.continue();
    const method = route.request().method();
    const ok = (data, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    const p = u.pathname;
    if (p === "/api/auth/me") return ok({ role: "admin" });
    if (p === `/api/org/contests/${uid}`)
      return ok({
        uid,
        title: "Team test",
        slug: "team-test",
        status: "scheduled",
        starts_at: "2026-12-01T10:00:00Z",
        ends_at: "2026-12-01T13:00:00Z",
        invite_code: "TEST",
        is_practice: false,
        problems: [],
        joined: false,
        frozen: false,
      });
    if (p.endsWith("/participants") && method === "GET") return ok(roster);
    if (p.endsWith("/team-round/teams") && method === "GET") {
      const answer = await teamRead();
      return ok(answer.body, answer.status);
    }
    if (p.endsWith(`/team-round/teams/${atlas}/members`) && method === "POST") {
      moves.push(route.request().postDataJSON());
      await beforeMove;
      return ok({ ok: true });
    }
    if (method !== "GET") return ok({ error: "unexpected write" }, 405);
    return ok(
      p.endsWith("/summary") ? { total: 0, pending: 0, verdicts: {} } : [],
    );
  });
  await page.goto(base + `/org/contests/${uid}#participants`);
  await page.getByText("Person 3", { exact: true }).waitFor();
  return { page, errors, moves };
}
const firstRead = Promise.withResolvers();
const failed = { status: 503, body: { error: "Service Unavailable" } };
const teamHeader = (page) =>
  page.getByRole("columnheader", { name: "Team", exact: true });

try {
  // 1. The team read fails once the roster has been showing teams: after a
  // move, with a team filter applied. The last good list stays, labelled.
  {
    let reads = 0;
    const move = Promise.withResolvers();
    const { page, errors, moves } = await open(
      () => (++reads === 1 ? { status: 200, body: teams() } : failed),
      move.promise,
    );
    await teamHeader(page).waitFor();
    await page.getByLabel("Team", { exact: true }).selectOption(hercules);
    await page.getByText("Person 2", { exact: true }).waitFor({ state: "detached" });
    await page.getByRole("checkbox", { name: "Select Person 1 (p1)" }).check();
    await page
      .getByLabel("Team to move the selection to")
      .selectOption(atlas);
    await page.getByRole("button", { name: "Move", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Move them" })
      .click();
    // The button of the running job says what runs; the mail button does not.
    await page
      .getByRole("button", { name: "Moving…", exact: true })
      .waitFor({ timeout: 5000 });
    for (const name of ["Email selected", "Revoke selected", "Moving…"])
      assert(
        await page.getByRole("button", { name, exact: true }).isDisabled(),
        `${name} is locked during a bulk job`,
      );
    move.resolve();
    await page.getByText("Moved 1 to Atlas.").waitFor();
    assert.deepEqual(moves, [{ user_uids: [roster[0].user_uid] }]);
    assert.equal(reads, 2);
    await page.getByText(/Teams could not be read\./).waitFor();
    // The column, the filter and the people it was showing are still there.
    assert.equal(await teamHeader(page).count(), 1);
    assert.equal(
      await page.getByLabel("Team", { exact: true }).inputValue(),
      hercules,
    );
    assert.equal(
      await page.getByText("Person 1", { exact: true }).isVisible(),
      true,
    );
    assert.equal(await page.getByText(/Nobody matches that/).count(), 0);
    assert.deepEqual(errors, []);
    await page.context().close();
    console.log("PASS a failed team re-read keeps the last teams and says so");
  }

  // 2. The first read fails: say so, instead of a roster that looks like a
  // contest with no teams.
  {
    const { page, errors } = await open(() => failed);
    await page.getByText(/Teams could not be read\./).waitFor();
    assert.equal(await teamHeader(page).count(), 0);
    assert.deepEqual(errors, []);
    await page.context().close();
  }

  // 3. No team round at all is the ordinary case and stays quiet.
  {
    const { page, errors } = await open(() => ({
      status: 404,
      body: { error: "Not found" },
    }));
    await page.waitForTimeout(500);
    assert.equal(await page.getByText(/Teams could not be read/).count(), 0);
    assert.equal(await teamHeader(page).count(), 0);
    assert.deepEqual(errors, []);
    await page.context().close();
    console.log("PASS first-read failure is reported; no team round is quiet");
  }
  // 4. Teams that arrive after the rows are drawn reach every row, and a move
  // shows on the row it moved. A row that keeps its old cells while the header
  // gains a Team column puts every later value under the wrong heading.
  {
    let reads = 0;
    const moved = () => {
      const [from, to] = teams();
      return [{ ...from, members: [] }, { ...to, members: from.members }];
    };
    const { page, errors } = await open(async () => {
      // Hold the first answer until the rows have been drawn without teams.
      if (++reads === 1) await firstRead.promise;
      return { status: 200, body: reads === 1 ? teams() : moved() };
    });
    assert.equal(await teamHeader(page).count(), 0);
    firstRead.resolve();
    await teamHeader(page).waitFor();
    const under = (name, heading) =>
      page.evaluate(
        ([name, heading]) => {
          const table = [...document.querySelectorAll("table")].find((t) =>
            t.textContent.includes(name),
          );
          const at = [...table.querySelectorAll("thead th")].findIndex(
            (th) => th.textContent.trim() === heading,
          );
          const row = [...table.querySelectorAll("tbody tr")].find((tr) =>
            tr.textContent.includes(name),
          );
          return row.children[at]?.textContent.trim() ?? null;
        },
        [name, heading],
      );
    const widths = await page.evaluate(() => {
      const table = document.querySelector("tbody input[type=checkbox]").closest("table");
      return [table.querySelector("thead tr"), ...table.querySelectorAll("tbody tr")].map(
        (tr) => tr.children.length,
      );
    });
    assert.deepEqual(widths, widths.map(() => widths[0]), "every row has a cell per heading");
    assert.match(await under("Person 1", "Team"), /Hercules/);
    assert.match(await under("Person 1", "Email"), /p1@example\.test/);
    assert.match(await under("Person 2", "Email"), /p2@example\.test/);

    await page.getByRole("checkbox", { name: "Select Person 1 (p1)" }).check();
    await page.getByLabel("Team to move the selection to").selectOption(atlas);
    await page.getByRole("button", { name: "Move", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Move them" }).click();
    await page.getByText("Moved 1 to Atlas.").waitFor();
    await page.locator("tbody tr", { hasText: "Person 1" }).getByText("Atlas").waitFor();
    assert.deepEqual(errors, []);
    await page.context().close();
    console.log("PASS late teams and moves reach every row, under the right heading");
  }
} finally {
  await browser.close();
}
