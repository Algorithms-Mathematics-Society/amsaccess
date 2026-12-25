// Who gets how many tries at the public sign-in forms, with the real limiter.
import assert from "node:assert/strict";
import test from "node:test";
import { app, setEnv } from "../helpers/app.mjs";

const CAMPUS = "203.0.113.7";
const ELSEWHERE = "198.51.100.9";

class AuthError extends Error {
  constructor(message, code, status = 401) {
    super(message);
    Object.assign(this, { code, status });
  }
}

/** The site with a Cognito that knows nobody and counts what reaches it. */
function site(env) {
  setEnv(env);
  delete globalThis.__amsRateLimitStore;
  const asked = [];
  const refuse = (what) => async (email) => {
    asked.push(`${what} ${email}`);
    throw new AuthError("Incorrect email or password.", "BAD_CREDENTIALS");
  };
  const { load } = app({
    modules: {
      "@/lib/server/cognito": {
        AuthError,
        signIn: refuse("sign-in"),
        signUp: refuse("sign-up"),
        confirmSignUp: refuse("enter-code"),
        resendCode: refuse("send-code"),
      },
    },
  });
  const post = (route, body, address = CAMPUS, headers = {}) =>
    load(`app/api/${route}/route.ts`).POST(
      new Request(`https://site.invalid/api/${route}`, {
        method: "POST",
        headers: { "x-real-ip": address, ...headers },
        body: JSON.stringify(body),
      }),
    );
  return { load, asked, post };
}

const FORMS = [
  ["auth/login", { password: "wrong-password" }],
  ["firms/auth/login", { password: "wrong-password" }],
  ["auth/signup", { password: "long-enough" }],
  ["auth/confirm", { code: "000000" }],
  ["auth/confirm", { resend: true }],
];

for (const [route, fields] of FORMS) {
  const name = `${route}${fields.resend ? " (send a code)" : ""}`;

  test(`${name}: one email gets ten tries, then waits`, async () => {
    const { post, asked } = site();
    const one = { email: "Somebody@Example.test ", ...fields };
    for (let i = 0; i < 10; i++)
      assert.equal((await post(route, one)).status, 401, `try ${i + 1}`);
    const refused = await post(route, one);
    assert.equal(refused.status, 429);
    const wait = Number(refused.headers.get("Retry-After"));
    assert(wait >= 1 && wait <= 300, `Retry-After ${wait}`);
    assert.equal(asked.length, 10, "a refused try never reaches Cognito");
    // Spelling the address differently is the same person.
    assert.equal(
      (await post(route, { ...one, email: "somebody@example.test" })).status,
      429,
    );
    // Neither a neighbour nor the owner of the account somewhere else waits.
    assert.equal(
      (await post(route, { ...one, email: "next@example.test" })).status,
      401,
    );
    assert.equal((await post(route, one, ELSEWHERE)).status, 401);
  });

  test(`${name}: hundreds behind one address get through, not endlessly many`, async () => {
    const { post, asked } = site();
    const from = (n, address) =>
      post(route, { email: `person${n}@example.test`, ...fields }, address);
    for (let n = 0; n < 600; n++)
      assert.equal((await from(n)).status, 401, `person ${n + 1}`);
    assert.equal((await from(600)).status, 429);
    assert.equal(asked.length, 600);
    assert.equal((await from(601, ELSEWHERE)).status, 401);
  });
}

test("the staff and the firm page share one allowance for a password", async () => {
  const { post } = site();
  const one = { email: "somebody@example.test", password: "wrong-password" };
  for (let i = 0; i < 5; i++) {
    assert.equal((await post("auth/login", one)).status, 401);
    assert.equal((await post("firms/auth/login", one)).status, 401);
  }
  assert.equal((await post("auth/login", one)).status, 429);
  assert.equal((await post("firms/auth/login", one)).status, 429);
});

test("a header the visitor sends does not give a new allowance", async () => {
  const made = (n) => ({
    "cf-connecting-ip": `192.0.2.${n}`,
    "x-forwarded-for": `192.0.2.${n}`,
    "x-client-ip": `192.0.2.${n}`,
    "true-client-ip": `192.0.2.${n}`,
    forwarded: `for=192.0.2.${n}`,
  });
  const { post, load } = site({
    AMSADMIN_USER: "desk",
    AMSADMIN_PASSWORD: "made-up",
    FINALS_DESK_USER: "desk",
    FINALS_DESK_PASSWORD: "made-up",
  });
  const { getClientIp } = load("lib/server/request.ts");
  const headers = (extra) => ({ headers: new Headers(extra) });
  assert.equal(getClientIp(headers({ ...made(1), "x-real-ip": CAMPUS })), CAMPUS);
  assert.equal(getClientIp(headers(made(1))), "unknown");

  for (const route of [
    "hidden-version/ascent-finals/login",
    "finals/interviews/admin/login",
  ]) {
    const statuses = [];
    for (let n = 1; n <= 8; n++)
      statuses.push(
        (await post(route, { user: "x", password: "wrong" }, CAMPUS, made(n)))
          .status,
      );
    assert.equal(statuses.filter((s) => s !== 429).length, 5, route);
    assert.notEqual(
      (await post(route, { user: "x", password: "wrong" }, ELSEWHERE)).status,
      429,
      `${route}: another address has its own allowance`,
    );
  }
});

for (const [what, answer] of [
  ["refuses the connection", () => Promise.reject(new TypeError("fetch failed"))],
  ["never answers", () => new Promise(() => {})],
])
  test(`when the shared store ${what}, this instance counts by itself`, async (t) => {
    const { post } = site({
      UPSTASH_REDIS_REST_URL: "https://store.invalid",
      UPSTASH_REDIS_REST_TOKEN: "made-up",
    });
    t.mock.method(globalThis, "fetch", answer);
    const logged = t.mock.method(console, "error", () => {});
    const one = { email: "somebody@example.test", password: "wrong-password" };
    const started = Date.now();
    assert.equal((await post("auth/login", one)).status, 401);
    assert(Date.now() - started < 2_500, "nobody waits long for a dead store");
    assert.match(logged.mock.calls[0].arguments[0], /upstash_ratelimit_error/);
    const statuses = await Promise.all(
      Array.from({ length: 12 }, async () => (await post("auth/login", one)).status),
    );
    assert.equal(statuses.filter((s) => s === 429).length, 3);
  });

// The console of the store offers its two settings under either pair of names.
for (const names of [
  ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"],
  ["UPSTASH_REDIS_URL", "UPSTASH_REDIS_TOKEN"],
])
  test(`tries are counted in the shared store set as ${names[0]}`, async (t) => {
    const { post } = site({ [names[0]]: "https://store.invalid", [names[1]]: "made-up" });
    const asked = [];
    t.mock.method(globalThis, "fetch", (address) => {
      asked.push(new URL(address).host);
      return Promise.reject(new TypeError("fetch failed"));
    });
    t.mock.method(console, "error", () => {});
    await post("auth/login", { email: "somebody@example.test", password: "wrong-password" });
    assert(asked.includes("store.invalid"), "the store was never asked");
  });

test("an address the store library does not take shuts nobody out", async (t) => {
  const { post } = site({ UPSTASH_REDIS_URL: "redis://store.invalid", UPSTASH_REDIS_TOKEN: "made-up" });
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "warn", () => {});
  const one = { email: "somebody@example.test", password: "wrong-password" };
  assert.equal((await post("auth/login", one)).status, 401);
});
