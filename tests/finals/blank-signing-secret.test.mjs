import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";

// The finals desk and the interview admin sign their own cookies. A signing
// setting that is set but blank is the unset case, never a key: an HMAC under
// an empty or guessable blank string is one anybody can compute.
const nodeRequire = createRequire(import.meta.url);
function load(path, env, jar = new Map()) {
  const context = {
    exports: {}, Buffer, URL, TextEncoder, atob, crypto, process: { env },
    require(name) {
      if (name === "crypto") return nodeRequire("node:crypto");
      if (name === "next/server") return nodeRequire("next/server");
      if (name === "@/lib/server/env" || name === "@/lib/server/consoleToken")
        return load(`${name.slice(2)}.ts`, env);
      if (name === "next/headers")
        return {
          cookies: async () => ({
            set: (key, value) => jar.set(key, value),
          }),
        };
      if (name === "@/lib/server/ownCookie") return { readOwnCookie: async (key) => jar.get(key) };
      throw Error(name);
    },
  };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    context,
  );
  return context.exports;
}
const tokenFor = (purpose) => (user, key) => {
  const payload = Buffer.from(JSON.stringify({ user, exp: Date.now() + 3_600_000 })).toString("base64url");
  return `${payload}.${createHmac("sha256", key).update(`${purpose}.v1.${payload}`).digest("base64url")}`;
};
const BLANK = ["", " ", "\t\n"];

const PORTALS = [
  {
    name: "finals desk",
    purpose: "finals-desk",
    path: "lib/server/finalsDesk.ts",
    cookie: "ams_finals_desk",
    login: { FINALS_DESK_USER: "door", FINALS_DESK_PASSWORD: "fixture-pass" },
    user: "door",
    keys: ["FINALS_DESK_SESSION_SECRET", "AMSADMIN_SESSION_SECRET", "AMS_SESSION_SECRET"],
    check: "isFinalsDeskAuthenticated",
    set: "setFinalsDeskSession",
    valid: "isValidFinalsDeskCredential",
  },
  {
    name: "interview admin",
    purpose: "ams-admin",
    path: "lib/server/amsAdmin.ts",
    cookie: "ams_admin_session",
    login: { AMSADMIN_USER: "admin", AMSADMIN_PASSWORD: "fixture-pass" },
    user: "admin",
    keys: ["AMSADMIN_SESSION_SECRET", "AUTH_SECRET", "NEXTAUTH_SECRET"],
    check: "isAmsAdminAuthenticated",
    set: "setAmsAdminSession",
    valid: "isValidAmsAdminCredential",
  },
];

for (const portal of PORTALS) {
  const token = tokenFor(portal.purpose);
  const accepts = (env, value) =>
    load(portal.path, env, new Map([[portal.cookie, value]]))[portal.check]();

  test(`${portal.name}: a blank signing setting is not a key`, async () => {
    for (const key of portal.keys)
      for (const blank of BLANK) {
        const env = { ...portal.login, [key]: blank };
        assert.equal(await accepts(env, token(portal.user, blank)), false, `${key} ${JSON.stringify(blank)}`);
        // It falls through to the next key, the same one an unset setting uses.
        assert.equal(await accepts(env, token(portal.user, "fixture-pass")), true, key);
      }
    const [first, second] = portal.keys;
    const env = { ...portal.login, [first]: "", [second]: "fixture-key" };
    assert.equal(await accepts(env, token(portal.user, "fixture-key")), true);
    assert.equal(await accepts(env, token(portal.user, "")), false);
  });

  test(`${portal.name}: a configured key still signs and is the only one accepted`, async () => {
    const env = { ...portal.login, [portal.keys[0]]: " fixture-key " };
    const jar = new Map();
    await load(portal.path, env, jar)[portal.set]();
    assert.equal(await accepts(env, jar.get(portal.cookie)), true);
    assert.equal(await accepts(env, token(portal.user, " fixture-key ")), true);
    assert.equal(await accepts(env, token(portal.user, "fixture-key")), false);
    assert.equal(await accepts(env, token(portal.user, "fixture-pass")), false);
  });

  test(`${portal.name}: a blank user or password leaves it closed`, async () => {
    for (const setting of Object.keys(portal.login))
      for (const blank of BLANK) {
        const env = { ...portal.login, [setting]: blank };
        const user = env[Object.keys(portal.login)[0]];
        const pass = env[Object.keys(portal.login)[1]];
        const module = load(portal.path, env);
        assert.equal(module[portal.valid](user, pass), false);
        assert.equal(await accepts(env, token(user, pass)), false);
        await assert.rejects(module[portal.set]());
      }
  });
}

test("the page gate and the API read the interview admin cookie with the same key", async () => {
  const { NextRequest } = nodeRequire("next/server");
  const token = tokenFor("ams-admin");
  const login = { AMSADMIN_USER: "admin", AMSADMIN_PASSWORD: "fixture-pass" };
  const opens = async (env, value) => {
    const response = await load("middleware.ts", env).middleware(
      new NextRequest("https://www.amsaccess.com/amsadmin/x", { headers: { cookie: `ams_admin_session=${value}` } }),
    );
    return response.headers.get("location") === null;
  };
  for (const blank of BLANK) {
    const env = { ...login, AMSADMIN_SESSION_SECRET: blank };
    assert.equal(await opens(env, token("admin", "fixture-pass")), true);
    assert.equal(await opens(env, token("admin", blank)), false);
  }
  assert.equal(await opens({ ...login, AMSADMIN_SESSION_SECRET: "k" }, token("admin", "k")), true);
  assert.equal(await opens({ ...login, AMSADMIN_PASSWORD: " " }, token("admin", " ")), false);
});
