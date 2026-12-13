// Production bundle, mocked API only. Never use real participant data or credentials.
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.ORG_TEST_URL || "http://127.0.0.1:3124";
const uid = "3fbf9cee-8b6e-4872-947f-c52b46bb572e";
const versionUid = "8a1d3c1e-5f0b-4a43-9d1e-2b6f7c9a0e11";
// The host ams-api signs by default; the CSP allows exactly this bucket.
const bucket = "https://ams-prod-objects.s3.amazonaws.com";
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROMIUM_PATH || process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  args: ["--no-sandbox"],
});

const version = (extra) => ({
  uid: versionUid,
  version: 1,
  time_limit_ms: 1000,
  memory_limit_mb: 256,
  notes: "",
  has_package: true,
  created_at: "2026-01-01T00:00:00Z",
  ...extra,
});
const problem = (versions) => ({
  uid,
  title: "Grid paths",
  slug: "grid-paths",
  visibility: "private",
  created_at: "2026-01-01T00:00:00Z",
  tags: [],
  versions,
});
const inspection = (name) => ({
  kind: "cxxprobe",
  problem_name: name,
  time_limit_ms: 1000,
  memory_limit_mb: 256,
  testcase_count: 3,
  has_checker: false,
  has_validator: false,
  has_generator: false,
  symbolic_rules: 0,
  warnings: [],
});

async function open(handle, storage) {
  const context = await browser.newContext();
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
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin === bucket && storage) return storage(route);
    if (u.origin !== base) return route.abort();
    if (!u.pathname.startsWith("/api/")) return route.continue();
    const method = route.request().method();
    // Resolves true so a handler's `return ok(...)` reads as "answered".
    const ok = async (data, status = 200) => {
      await route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
      return true;
    };
    if (u.pathname === "/api/auth/me") return ok({ role: "admin" });
    if (await handle({ route, u, method, ok })) return;
    if (method !== "GET") throw Error("Unexpected mutation " + u.pathname);
    return ok([]);
  });
  return { page, errors };
}

// Every check runs, so one failure does not hide the others.
const failed = [];
async function check(name, run) {
  try {
    await run();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed.push(name);
    console.error(`FAIL ${name}\n${error.stack ?? error}`);
  }
}

try {
  // 1. A failed verification whose report is not the full shape. ams-api
  // stores {ok, errors} with no warnings when the judge sends an empty
  // report, and the report is otherwise whatever the judge wrote.
  await check("incomplete verification report opens without a crash", async () => {
    const { page, errors } = await open(({ u, method, ok }) => {
      if (u.pathname === "/api/org/problems" && method === "GET")
        return ok([
          problem([
            version({
              judge_kind: "cp",
              build_status: "failed",
              build_report: { ok: false, errors: ["empty report"] },
              cp: { max_score: 100, test_count: 12, sample_count: 2 },
            }),
          ]),
        ]);
    });
    await page.goto(`${base}/org/problems`);
    await page.getByText("verification failed").waitFor();
    await page.getByText("100 pts").waitFor();
    await page.getByRole("button", { name: "Verification report" }).click();
    await page.getByText("0 tests validated").waitFor();
    assert.equal(await page.getByText("empty report").count(), 1);
    assert.equal(
      await page.getByRole("button", { name: "Re-verify" }).isVisible(),
      true,
    );
    assert.equal(await page.getByText("Grid paths").first().isVisible(), true);
    assert.deepEqual(errors, []);
    await page.context().close();
  });

  // 1b. The same panel when the lists are there but are not what the types
  // say: subtasks that is not an array, and a hole in the solutions list.
  await check("non-array subtasks and a null solution row render", async () => {
    const { page, errors } = await open(({ u, method, ok }) => {
      if (u.pathname === "/api/org/problems" && method === "GET")
        return ok([
          problem([
            version({
              judge_kind: "cp",
              build_status: "ready",
              build_report: {
                ok: true,
                errors: [],
                warnings: [],
                tests: 12,
                solutions: [
                  null,
                  { name: "main.cpp", tag: "MA", language: "cpp.g++17", ok: true, verdict: "OK" },
                ],
              },
              cp: {
                max_score: 100,
                test_count: 12,
                sample_count: 2,
                subtasks: { first: { points: 40 } },
              },
            }),
          ]),
        ]);
    });
    await page.goto(`${base}/org/problems`);
    await page.getByText("verified", { exact: true }).waitFor();
    await page.getByText("100 pts · 0 subtasks").waitFor();
    await page.getByRole("button", { name: "Verification report" }).click();
    await page.getByText("12 tests validated").waitFor();
    assert.equal(await page.getByText("main.cpp").count(), 1);
    assert.equal(await page.getByRole("row").count(), 2);
    assert.deepEqual(errors, []);
    await page.context().close();
  });

  // 2. Two packages chosen in quick succession: the first inspection answers
  // last. The preview must describe the file that Create version will send.
  await check("a late inspection never replaces the chosen package", async () => {
    let releaseAlpha;
    const alphaHeld = new Promise((resolve) => {
      releaseAlpha = resolve;
    });
    let alphaSeen;
    const alphaArrived = new Promise((resolve) => {
      alphaSeen = resolve;
    });
    const uploads = [];
    const { page, errors } = await open(async ({ route, u, method, ok }) => {
      const body = () =>
        route.request().postDataBuffer()?.toString("latin1") ?? "";
      if (u.pathname === "/api/org/problems" && method === "GET")
        return ok([problem([])]);
      if (u.pathname === "/api/org/problems/inspect" && method === "POST") {
        if (body().includes('filename="alpha.cxxpkg"')) {
          alphaSeen();
          await alphaHeld;
          return ok(inspection("Alpha package"));
        }
        return ok(inspection("Beta package"));
      }
      if (
        u.pathname === `/api/org/problems/${uid}/versions` &&
        method === "POST"
      ) {
        uploads.push(body().includes('filename="beta.cxxpkg"'));
        return ok(version({}), 201);
      }
    });
    await page.goto(`${base}/org/problems`);
    await page.getByText("Grid paths").first().waitFor();
    const input = page.locator(`#pkg-${uid}`);
    const file = (name) => ({
      name,
      mimeType: "application/octet-stream",
      buffer: Buffer.from(name),
    });
    await input.setInputFiles(file("alpha.cxxpkg"));
    await alphaArrived;
    await input.setInputFiles(file("beta.cxxpkg"));
    await page.getByText("Beta package").waitFor();
    const late = page.waitForResponse(
      (r) => r.url().endsWith("/api/org/problems/inspect") && r.ok(),
    );
    releaseAlpha();
    await late;
    await page.waitForTimeout(300);
    assert.equal(await page.getByText("Alpha package").count(), 0);
    assert.equal(await page.getByText("Beta package").count(), 1);
    await page.getByRole("button", { name: "Create version" }).click();
    await page.getByText("Beta package").waitFor({ state: "detached" });
    assert.deepEqual(uploads, [true]);
    assert.deepEqual(errors, []);
    await page.context().close();
  });

  // 3. A package too large for a dry run goes from the browser to the
  // presigned S3 POST. The site's own CSP has to let that request leave.
  await check("large Polygon package reaches storage past the CSP", async () => {
    const key = "uploads/polygon/0123456789abcdef0123456789abcdef.zip";
    let stored = 0;
    const adopted = [];
    let versions = [];
    const { page, errors } = await open(
      ({ route, u, method, ok }) => {
        if (u.pathname === "/api/org/problems" && method === "GET")
          return ok([problem(versions)]);
        if (u.pathname === `/api/org/problems/${uid}/versions/upload-url`)
          return ok({
            url: `${bucket}/`,
            fields: { key, "Content-Type": "application/zip" },
            key,
            max_bytes: 256 * 1024 * 1024,
          });
        if (u.pathname === `/api/org/problems/${uid}/versions/from-upload`) {
          adopted.push(route.request().postDataJSON());
          versions = [version({ judge_kind: "cp", build_status: "ready" })];
          return ok(versions[0], 201);
        }
      },
      (route) => {
        if (route.request().method() === "POST") stored++;
        return route.fulfill({
          status: 204,
          headers: { "access-control-allow-origin": "*" },
        });
      },
    );
    await page.goto(`${base}/org/problems`);
    await page.getByText("Grid paths").first().waitFor();
    await page.locator(`#pkg-${uid}`).setInputFiles({
      name: "grid-paths.zip",
      mimeType: "application/zip",
      buffer: Buffer.alloc(5 * 1024 * 1024, 1),
    });
    await page.getByText(/Large packages go straight to storage/).waitFor();
    await page.getByRole("button", { name: "Create version" }).click();
    await page.getByText("verified", { exact: true }).waitFor();
    assert.equal(await page.getByText(/The upload was interrupted/).count(), 0);
    assert.equal(stored, 1);
    assert.deepEqual(adopted, [{ key }]);
    assert.deepEqual(errors, []);
    await page.context().close();
  });
  assert.deepEqual(failed, []);
} finally {
  await browser.close();
}
