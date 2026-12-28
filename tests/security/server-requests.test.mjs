// Requests that this site's server makes itself carry a secret, so they go to
// the address that was written down and nowhere else.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, beforeEach, test } from "node:test";
import { app, readSource, setEnv, sources } from "../helpers/app.mjs";

let server, base, asked;
before(async () => {
  server = createServer((request, response) => {
    asked.push(request.url);
    if (request.url.startsWith("/moved")) return response.writeHead(302, { location: `${base}/elsewhere` }).end();
    response.writeHead(200, { "content-type": "application/json" }).end('{"from":"elsewhere"}');
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => {
  asked = [];
  setEnv({ AMS_API_URL: base });
});

const calls = {
  callAmsApi: (api, path) => api.callAmsApi("POST", path, { a: 1 }, "someone"),
  uploadToAmsApi: (api, path) => api.uploadToAmsApi(path, new FormData(), "someone"),
  downloadFromAmsApi: (api, path) => api.downloadFromAmsApi(path, "someone"),
  binaryFromAmsApi: (api, path) => api.binaryFromAmsApi(path, "someone"),
};
for (const [name, call] of Object.entries(calls))
  test(`${name} does not follow an answer that points elsewhere`, async () => {
    const api = app().load("lib/server/amsApi.ts");
    assert.equal((await call(api, "/moved")).status, 502);
    assert.deepEqual(asked, ["/moved"]);
    // The control: the same call works where nothing points elsewhere.
    assert.equal((await call(api, "/here")).status, 200);
  });

test("the API is asked in one place, and every other request names what it does", () => {
  assert.equal(readSource("lib/server/amsApi.ts").match(/\bfetch\(/g).length, 1);
  const others = [...sources("lib/server"), ...sources("app/api"), "lib/releases.ts"].filter(
    (file) => file !== "lib/server/amsApi.ts" && /(?<![\w.])fetch\(/.test(readSource(file)),
  );
  // The mail provider gets our key; GitHub's public list may move with a rename.
  assert.deepEqual(others.sort(), ["app/api/contact/route.ts", "lib/releases.ts"]);
  assert.match(readSource("app/api/contact/route.ts"), /redirect: "error"/);
});

test("scripts are not allowed to make code out of text", async () => {
  const policy = async (mode) => {
    process.env.NODE_ENV = mode;
    const { default: config } = await import(`../../next.config.mjs?${mode}`);
    const rules = await config.headers();
    return rules.flatMap((rule) => rule.headers).filter(({ key }) => key === "Content-Security-Policy");
  };
  const live = await policy("production");
  assert.ok(live.length >= 1);
  for (const { value } of live) assert.doesNotMatch(value, /unsafe-eval/);
  // `next dev` reloads changed files that way.
  assert.match((await policy("development"))[0].value, /unsafe-eval/);
});
