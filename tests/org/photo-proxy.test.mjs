// The three routes that show a photograph of a person, with the real proxy.
import assert from "node:assert/strict";
import test from "node:test";
import { app, sessionCookie, setEnv } from "../helpers/app.mjs";

const UID = "11111111-1111-4111-8111-111111111111";
const ROUTES = [
  ["org/students/[uid]/photo", "No photo.", "Cannot load photo."],
  ["org/students/[uid]/invigilation/flag/[flagUid]", "No image for this flag.", "Cannot load image."],
  ["org/contests/[uid]/invigilation/photo/[sessionUid]/[kind]", "No photo for this session.", "Cannot load photo."],
];
const JPEG = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x80);

function get(route, answer) {
  setEnv();
  globalThis.fetch = answer;
  const { load } = app({ cookies: { ams_session: sessionCookie("staff") } });
  return load(`app/api/${route}/route.ts`).GET(new Request("https://site.invalid/"), {
    params: Promise.resolve({ uid: UID, flagUid: UID, sessionUid: UID, kind: "entry" }),
  });
}
const sends = (type, status = 200) => async () =>
  new Response(JPEG, { status, headers: type ? { "content-type": type } : {} });

for (const [route, missing, failed] of ROUTES) {
  test(`${route}: a photo arrives byte for byte and is not kept`, async () => {
    const response = await get(route, sends("image/jpeg"));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), JPEG);
  });

  test(`${route}: anything but a photo is refused`, async () => {
    for (const type of ["text/html", "image/svg+xml", "application/octet-stream", null]) {
      const response = await get(route, sends(type));
      assert.equal(response.status, 502, String(type));
      assert.deepEqual(await response.json(), { error: failed });
    }
  });

  test(`${route}: a missing photo and a failed read are told apart`, async () => {
    const none = await get(route, sends("application/json", 404));
    assert.equal(none.status, 404);
    assert.deepEqual(await none.json(), { error: missing });
    for (const status of [403, 500]) {
      const response = await get(route, sends("application/json", status));
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: failed });
    }
  });

  test(`${route}: an API that never answers is given up on`, async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    let asked;
    const reached = new Promise((resolve) => (asked = resolve));
    const waiting = get(route, (_url, { signal } = {}) => {
      asked();
      return new Promise((_resolve, reject) =>
        signal?.addEventListener("abort", () => reject(signal.reason)),
      );
    });
    await reached;
    t.mock.timers.tick(20_000);
    t.mock.timers.reset();
    const response = await Promise.race([
      waiting,
      new Promise((resolve) => setTimeout(resolve, 200, null)),
    ]);
    assert.equal(response?.status, 502);
  });
}
