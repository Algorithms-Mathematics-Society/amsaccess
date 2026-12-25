import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";
import * as body from "../../src/lib/server/body.ts";

// Every call to ams-api carries this site's own credential, so the address
// must be the one the route wrote. A route parameter is one name in that
// address: it may never add a segment, climb out of one, or end it early.
const nodeRequire = createRequire(import.meta.url);
const src = fileURLToPath(new URL("../../src", import.meta.url));
const UID = "11111111-1111-4111-8111-111111111111";

class NextResponse extends Response {
  static json(data, init) {
    return new NextResponse(JSON.stringify(data), init);
  }
}
function load(path, modules = {}, globals = {}) {
  const context = {
    exports: {}, URL, URLSearchParams, TextEncoder, ReadableStream, Response, Request, FormData, File, crypto,
    AbortController, DOMException, setTimeout, clearTimeout,
    process: { env: { AMS_INTERNAL_API_SECRET: "fixture-only", AMS_API_URL: "https://api.invalid" } },
    require(name) {
      if (name === "next/server") return { NextResponse };
      if (name in modules) return modules[name];
      throw Error(name);
    },
    ...globals,
  };
  const { outputText } = ts.transpileModule(readFileSync(join(src, path), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, context);
  return context.exports;
}
function client({ role } = {}) {
  const sent = [];
  const api = load("lib/server/amsApi.ts", {}, {
    fetch: async (url) => {
      // Who is asking is a fixed address, read beside the call under test.
      if (role && url === "https://api.invalid/auth/me") return Response.json({ role });
      sent.push(url);
      return url.includes("/photo")
        ? new Response("jpeg", { headers: { "content-type": "image/jpeg" } })
        : Response.json({ ok: true });
    },
  });
  const access = load("lib/server/contestAccess.ts", { "@/lib/server/amsApi": api });
  return { api, access, sent };
}

const REFUSED = {
  "dot segments": ["/contests/../elsewhere", "/contests/..", "/contests/./x", "/contests/x/../../y"],
  "encoded dot segments": ["/contests/%2e%2e/elsewhere", "/contests/.%2E/x", "/contests/%2e/x"],
  "a separator inside a name": ["/contests/a%2Fb", "/contests/..%2Felsewhere", "/contests/a%5Cb", "/contests/..\\elsewhere"],
  "control characters": ["/contests/.\t./x", "/contests/a\nb", "/contests/a%0Ab", "/contests/a%00", "/contests/a%7F"],
  "a fragment": ["/contests/a#/scoreboard", "/contests/a#"],
  "a path cut short by a query": ["/contests/a?/scoreboard", "/contests/a?b=c/scoreboard", "/contests/a?b=c?limit=5"],
  "an address that is not a plain path": ["", "contests", "//other.invalid/x", "/contests//x", ".other.invalid/x", "@other.invalid/x"],
  "text that was never encoded": ["/contests/a b", "/contests/%zz", "/contests/a%", "/contests/\u0906"],
};
const ACCEPTED = [
  "/auth/me",
  `/contests/${UID}`,
  `/contests/${UID}?purge=true`,
  `/contests/${UID}/participants/asha.rao-7k2/sign-in-code`,
  `/contests/${UID}/participants/${encodeURIComponent("asha+1@example.org")}/revoke`,
  `/students/${encodeURIComponent("what?#50% (a)'s \u0906\u0936\u093e")}/profile`,
  "/students/a..b/profile",
  "/students/.../profile",
  "/students/export.csv?",
  `/students?${new URLSearchParams({ q: "O'Brien / a?b#c \u0906", limit: "5" })}`,
  `/org/support/${UID}/notes?${new URLSearchParams({ after: "2026-12-01T10:00:00+05:30", cursor: "a+/b==" })}`,
];

test("the shared client sends only an address it was given whole", async () => {
  const { api, sent } = client();
  const callers = {
    callAmsApi: async (path) => (await api.callAmsApi("GET", path, null, "staff")).status,
    proxyToAmsApi: async (path) => (await api.proxyToAmsApi("GET", path, null, "staff")).status,
    uploadToAmsApi: async (path) => (await api.uploadToAmsApi(path, new FormData(), "staff")).status,
    downloadFromAmsApi: async (path) => (await api.downloadFromAmsApi(path, "staff")).status,
    binaryFromAmsApi: async (path) => (await api.binaryFromAmsApi(path, "staff")).status,
  };
  for (const [name, call] of Object.entries(callers)) {
    for (const [why, paths] of Object.entries(REFUSED))
      for (const path of paths) {
        assert.equal(await call(path), 400, `${name}, ${why}: ${JSON.stringify(path)}`);
        assert.equal(sent.length, 0, `${name} sent ${JSON.stringify(path)}`);
      }
    for (const path of ACCEPTED) {
      assert.equal(await call(path), 200, `${name}: ${path}`);
      assert.deepEqual(sent.splice(0), [`https://api.invalid${path}`]);
    }
  }
});

test("a refused address says so in words", async () => {
  const { api } = client();
  const res = await api.callAmsApi("GET", "/contests/..", null, "staff");
  assert.equal(res.ok, false);
  assert.equal(api.errorMessage(res.data), "That address is not valid.");
});

test("a route hands its parameter over as one name", async () => {
  for (const [path, method, before, after] of [
    ["app/api/contest/[uid]/route.ts", "GET", "/contests/", ""],
    ["app/api/contest/[uid]/scoreboard/route.ts", "GET", "/contests/", "/scoreboard"],
    ["app/api/org/contests/[uid]/schedule/route.ts", "POST", "/contests/", "/schedule"],
    ["app/api/org/students/[uid]/route.ts", "PATCH", "/students/", ""],
    ["app/api/org/students/[uid]/photo/route.ts", "GET", "/students/", "/photo"],
  ]) {
    const { api, access, sent } = client({ role: "owner" });
    const handler = load(path, {
      "@/lib/server/amsApi": api,
      "@/lib/server/body": body,
      "@/lib/server/contestAccess": access,
      "@/lib/server/session": { requireSubject: async () => "staff" },
    })[method];
    const call = (uid) =>
      handler(
        new Request("http://x/", { method, ...(method === "GET" ? {} : { body: "{}" }) }),
        { params: Promise.resolve({ uid }) },
      );
    assert.equal((await call(UID)).status, 200, path);
    assert.deepEqual(sent.splice(0), [`https://api.invalid${before}${UID}${after}`]);
    // A name with reserved characters stays inside its own segment.
    await call("a?b=c#d");
    assert.deepEqual(sent.splice(0), [`https://api.invalid${before}a%3Fb%3Dc%23d${after}`]);
    for (const uid of ["..", "a/b", "../elsewhere?", "..\\elsewhere"]) {
      assert.ok((await call(uid)).status >= 400, `${path} ${uid}`);
      assert.deepEqual(sent, [], `${path} ${uid}`);
    }
  }
});

test("a query value cannot add a second parameter", async () => {
  const { api, access, sent } = client({ role: "owner" });
  const { GET } = load("app/api/contest/submissions/route.ts", {
    "@/lib/server/amsApi": api,
    "@/lib/server/contestAccess": access,
    "@/lib/server/session": { requireSubject: async () => "staff" },
  });
  await GET(new Request("http://x/?contest_uid=a%26user_uid%3Db"));
  assert.deepEqual([...new URL(sent[0]).searchParams], [["contest_uid", "a&user_uid=b"]]);
});

// ---- Source check: every route file, including ones written later. ----

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(dir, entry.name))
      : /\.tsx?$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );
/** Route parameters put into an address without encodeURIComponent. */
function rawParameters(code) {
  const file = ts.createSourceFile("x.tsx", code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const names = new Set();
  const isParams = (node) => /(^|\.)params\b/.test(node?.getText(file).replace(/^\(?await\s+/, "") ?? "");
  const collect = (node) => {
    if (ts.isVariableDeclaration(node) && node.initializer && isParams(node.initializer)) {
      if (ts.isIdentifier(node.name)) names.add(node.name.text);
      else for (const item of node.name.elements) if (ts.isIdentifier(item.name)) names.add(item.name.text);
    }
    ts.forEachChild(node, collect);
  };
  collect(file);
  /** Does this expression carry a parameter that nothing has encoded? */
  const raw = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText(file) === "encodeURIComponent") return false;
    if (ts.isConditionalExpression(node)) return raw(node.whenTrue) || raw(node.whenFalse);
    if (ts.isPropertyAccessExpression(node) && isParams(node.expression)) return true;
    if (ts.isIdentifier(node)) return names.has(node.text);
    // `x.map(encodeURIComponent).join("/")` encodes every item.
    if (ts.isCallExpression(node) && /\.map\(encodeURIComponent\)/.test(node.getText(file))) return false;
    return ts.forEachChild(node, (child) => raw(child) || undefined) ?? false;
  };
  const found = [];
  const visit = (node) => {
    if (ts.isTemplateExpression(node) && [node.head, ...node.templateSpans.map((s) => s.literal)].some((part) => part.text.includes("/")))
      for (const span of node.templateSpans) if (raw(span.expression)) found.push(span.expression.getText(file));
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken &&
      /["'`]\//.test(node.getText(file))
    )
      for (const side of [node.left, node.right])
        if (!ts.isTemplateExpression(side) && !ts.isBinaryExpression(side) && raw(side)) found.push(side.getText(file));
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

test("the source check sees a raw parameter and passes an encoded one", () => {
  const route = (body) => `export async function GET(r: Request, ctx: C) { ${body} }`;
  for (const bad of [
    "const { uid } = await ctx.params; return call(`/a/${uid}`);",
    "const { uid: id } = await params; const path = `/a/${id}/b`; return call(path);",
    "const p = await ctx.params; return call(`/a/${p.uid}`);",
    "return call(`/a/${(await ctx.params).uid}`);",
    'const { uid } = await ctx.params; return call("/a/" + uid);',
    'const { path = [] } = await ctx.params; return call(`/a${path.length ? "/" + path.join("/") : ""}`);',
    "const { uid, other } = await ctx.params; return call(`/a/${encodeURIComponent(uid)}/${other}`);",
  ])
    assert.notDeepEqual(rawParameters(route(bad)), [], bad);
  for (const good of [
    "const { uid } = await ctx.params; return call(`/a/${encodeURIComponent(uid)}/b${query}`);",
    'const { path = [] } = await ctx.params; return call(`/a/${path.map(encodeURIComponent).join("/")}`);',
    "const { uid } = await ctx.params; return Response.json({ error: `No ${uid}` });",
  ])
    assert.deepEqual(rawParameters(route(good)), [], good);
});

test("no file that reaches ams-api puts a raw route parameter in an address", () => {
  const checked = files(join(src, "app")).filter(
    (path) => path.startsWith(join(src, "app", "api")) || /server\/amsApi/.test(readFileSync(path, "utf8")),
  );
  assert.ok(checked.filter((path) => path.endsWith("route.ts")).length > 60, "the walk found the routes");
  const found = checked.flatMap((path) =>
    rawParameters(readFileSync(path, "utf8")).map((name) => `${relative(src, path)}: ${name}`),
  );
  assert.deepEqual(found, [], "wrap these in encodeURIComponent()");
});

test("only the shared client knows where ams-api is", () => {
  // A file that builds its own address would go round the check above.
  const allowed = ["lib/server/amsApi.ts", "lib/server/env.ts"];
  const found = files(src)
    .filter((path) => /AMS_API_URL/.test(readFileSync(path, "utf8")))
    .map((path) => relative(src, path));
  assert.deepEqual(found.sort(), allowed, "use amsApiUrl() from lib/server/amsApi");
});

test("middleware refuses an API path whose parameter would not be one plain name", async () => {
  const { NextRequest } = nodeRequire("next/server");
  const { unstable_doesMiddlewareMatch } = nodeRequire("next/experimental/testing/server");
  const { middleware, config } = load("middleware.ts", { "next/server": nodeRequire("next/server") }, { require: nodeRequire });
  const run = async (path, host = "www.amsaccess.com") => {
    const url = `https://${host}${path}`;
    if (!unstable_doesMiddlewareMatch({ config, url, headers: { host } })) return "not run";
    return middleware(new NextRequest(url, { headers: { host } }));
  };
  for (const name of ["..%2Fx", "a%2fb", "..%5Cx", "a%3Fb", "a%23b", "a%00", "a%0a", "%252e%252e", "%252E", "..%252Fx", "a%255cb"])
    for (const host of ["www.amsaccess.com", "org.amsaccess.com"])
      for (const path of [`/api/contest/${name}`, `/api/org/contests/${name}/schedule`]) {
        const response = await run(path, host);
        assert.equal(response.status, 400, `${host}${path}`);
        assert.equal((await response.json()).error, "That address is not valid.");
      }
  // An ordinary call never reaches middleware, so uploads and caching headers
  // are untouched; an encoded but plain name passes with nothing added.
  for (const path of [`/api/org/contests/${UID}/scoreboard?q=a%2Fb%3F`, "/api/org/problems/inspect", "/api/org/students/a..b/profile"])
    assert.equal(await run(path), "not run", path);
  for (const name of ["asha%2B1%40example.org", "asha%20rao", "%E0%A4%86", "50%25", "a%2Eb"]) {
    for (const host of ["www.amsaccess.com", "org.amsaccess.com"]) {
      const response = await run(`/api/org/students/${name}/profile`, host);
      assert.equal(response.headers.get("x-middleware-next"), "1", name);
      assert.deepEqual([...response.headers.keys()], ["x-middleware-next"], name);
    }
  }
});
