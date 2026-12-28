// The two consoles with one shared login: what their cookies are good for.
import assert from "node:assert/strict";
import test from "node:test";
import { app, setEnv } from "../helpers/app.mjs";

const DESK = "ams_finals_desk";
const ADMIN = "ams_admin_session";
const HOUR = 3_600_000;
// One name and one key for both, so that only the purpose tells them apart.
const SHARED = {
  AMSADMIN_USER: "admin",
  AMSADMIN_PASSWORD: "admin-password",
  AMSADMIN_SESSION_SECRET: "one-key",
};

function consoles(cookies = {}) {
  setEnv(SHARED);
  const options = {};
  const { load, jar } = app({
    cookies,
    modules: {
      "next/headers": {
        headers: async () => new Headers(),
        cookies: async () => ({
          get: (name) => (jar.has(name) ? { value: jar.get(name) } : undefined),
          set: (name, value, given) => {
            jar.set(name, value);
            options[name] = given;
          },
          delete: (name) => jar.delete(name),
        }),
      },
    },
  });
  const desk = load("lib/server/finalsDesk.ts");
  const admin = load("lib/server/amsAdmin.ts");
  return { desk, admin, jar, options, load };
}
async function signedIn() {
  const site = consoles();
  await site.desk.setFinalsDeskSession();
  await site.admin.setAmsAdminSession();
  return { ...site, [DESK]: site.jar.get(DESK), [ADMIN]: site.jar.get(ADMIN) };
}

/** Whether middleware lets this admin cookie into /amsadmin. */
async function middlewareLets(load, value) {
  const { NextRequest } = await import("next/server.js");
  const response = await load("middleware.ts").middleware(
    new NextRequest("https://site.invalid/amsadmin", {
      headers: { cookie: `${ADMIN}=${value}` },
    }),
  );
  return !response.headers.has("location");
}

test("each console takes its own cookie", async () => {
  const { desk, admin, load, ...made } = await signedIn();
  assert.equal(await desk.isFinalsDeskAuthenticated(), true);
  assert.equal(await admin.isAmsAdminAuthenticated(), true);
  assert.equal(await middlewareLets(load, made[ADMIN]), true);
});

test("a cookie of one console does not open the other", async () => {
  const made = await signedIn();
  const swapped = consoles({ [DESK]: made[ADMIN], [ADMIN]: made[DESK] });
  assert.equal(await swapped.desk.isFinalsDeskAuthenticated(), false);
  assert.equal(await swapped.admin.isAmsAdminAuthenticated(), false);
  assert.equal(await middlewareLets(swapped.load, made[DESK]), false);
});

test("a session ends by itself, and a changed value is refused", async (t) => {
  const made = await signedIn();
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const { desk, admin, load } = consoles({ [DESK]: made[DESK], [ADMIN]: made[ADMIN] });
  t.mock.timers.setTime(now + 11 * HOUR);
  assert.equal(await desk.isFinalsDeskAuthenticated(), true);
  t.mock.timers.setTime(now + 13 * HOUR);
  assert.equal(await desk.isFinalsDeskAuthenticated(), false);
  assert.equal(await admin.isAmsAdminAuthenticated(), true);
  assert.equal(await middlewareLets(load, made[ADMIN]), true);
  t.mock.timers.setTime(now + 25 * HOUR);
  assert.equal(await admin.isAmsAdminAuthenticated(), false);
  assert.equal(await middlewareLets(load, made[ADMIN]), false);
  t.mock.timers.setTime(now);

  const longer = Buffer.from(
    JSON.stringify({ user: "admin", exp: now + 1_000 * HOUR }),
  ).toString("base64url");
  const forged = `${longer}.${made[ADMIN].split(".")[1]}`;
  const other = consoles({ [DESK]: forged, [ADMIN]: forged });
  assert.equal(await other.desk.isFinalsDeskAuthenticated(), false);
  assert.equal(await other.admin.isAmsAdminAuthenticated(), false);
  assert.equal(await middlewareLets(other.load, forged), false);
});

test("scripts and other sites never get either cookie", async () => {
  const { options } = await signedIn();
  for (const name of [DESK, ADMIN]) {
    assert.equal(options[name].httpOnly, true, name);
    assert.equal(options[name].secure, true, name);
    assert.equal(options[name].sameSite, "strict", name);
  }
});
