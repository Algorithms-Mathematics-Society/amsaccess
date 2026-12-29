// The site's own server code, loaded for a test the way Next would run it.
//
// `load(path)` compiles a file under src/ and everything it imports from src/,
// so a route is tested together with the session, access and API code it really
// uses. Only the outside is replaced: the request's cookies, and `fetch`,
// which the test hands over on globalThis or through `api()`.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
export const src = fileURLToPath(new URL("../../src", import.meta.url));

export const SECRET = "fixture-internal-secret";
/** Settings every test starts from; none of them is real. */
export const ENV = {
  NODE_ENV: "production",
  AMS_API_URL: "https://api.invalid",
  AMS_INTERNAL_API_SECRET: SECRET,
};

const OUTSIDE = /^(AMS_|AMSADMIN_|AUTH_SECRET$|NEXTAUTH_SECRET$|FINALS_|UPSTASH_|RESEND_|KV_|VERCEL)/;
/** Settings as given and nothing left over from the machine or another test. */
export function setEnv(extra = {}) {
  for (const name of Object.keys(process.env)) if (OUTSIDE.test(name)) delete process.env[name];
  Object.assign(process.env, ENV, extra);
}

/** A signed-in person's cookie value, made without the code under test. */
export function sessionCookie(subject, { secret = SECRET, expires = Math.floor(Date.now() / 1000) + 3600 } = {}) {
  const payload = `${subject}.${expires}`;
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

function resolve(name, from) {
  const base = name.startsWith("@/") ? join(src, name.slice(2)) : join(dirname(from), name);
  const found = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find(
    (path) => existsSync(path) && statSync(path).isFile(),
  );
  if (!found) throw new Error(`${name} (from ${relative(src, from)}) was not found`);
  return found;
}

const outputs = new Map();
function compiled(path) {
  if (!outputs.has(path)) {
    const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
      fileName: path,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    outputs.set(path, outputText);
  }
  return outputs.get(path);
}

/**
 * One fresh copy of the app's modules.
 *
 * `cookies` is the request's cookie jar as a plain object, `headers` are its
 * headers, and `modules` replaces an import by the name the file uses for it.
 */
export function app({ cookies = {}, headers = {}, modules = {} } = {}) {
  const jar = new Map(Object.entries(cookies));
  const store = {
    get: (name) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    has: (name) => jar.has(name),
    set: (name, value) => void jar.set(name, value),
    delete: (name) => void jar.delete(name),
  };
  const outside = {
    "next/headers": { cookies: async () => store, headers: async () => new Headers(headers) },
    ...modules,
  };
  const loaded = new Map();
  function run(path) {
    if (loaded.has(path)) return loaded.get(path).exports;
    const module = { exports: {} };
    loaded.set(path, module);
    const require = (name) => {
      if (name in outside) return outside[name];
      return name.startsWith("@/") || name.startsWith(".") ? run(resolve(name, path)) : nodeRequire(name);
    };
    new Function("require", "module", "exports", compiled(path))(require, module, module.exports);
    return module.exports;
  }
  return { load: (path) => run(join(src, path)), jar };
}

/**
 * A made-up ams-api. `answer(method, path, body, subject)` returns
 * `[status, data, headers]`; every call is kept in `calls`.
 */
export function api(answer) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const { pathname, search, origin } = new URL(url);
    const headers = new Headers(init.headers);
    const call = {
      method: init.method ?? "GET",
      path: pathname + search,
      origin,
      subject: headers.get("x-auth-subject"),
      body: typeof init.body === "string" ? JSON.parse(init.body) : (init.body ?? null),
    };
    calls.push(call);
    const [status, data, extra] = await answer(call.method, call.path, call.body, call.subject);
    return new Response(status === 204 ? null : JSON.stringify(data), {
      status,
      headers: { "content-type": "application/json", ...extra },
    });
  };
  return calls;
}

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );

/** Every source file under a folder of src/, by its path from src/. */
export const sources = (dir) =>
  walk(join(src, dir)).filter((path) => /\.tsx?$/.test(path)).map((path) => relative(src, path)).sort();
export const readSource = (file) => readFileSync(join(src, file), "utf8");
