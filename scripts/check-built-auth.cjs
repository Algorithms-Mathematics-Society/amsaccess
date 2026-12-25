// Run after pnpm build. Exercise every compiled API handler without a listening
// socket, real credentials, or a backend connection; anonymous requests must
// stop at auth. The routes come from the build's own manifest, and the few that
// are open are named in open-routes.mjs.
process.env.NODE_ENV = "production";
// Made-up settings, whatever the machine has: a handler that is missing its
// check must fail here, not reach something real.
for (const name of Object.keys(process.env))
  if (/^(AMS_|AMSADMIN_|AUTH_SECRET$|NEXTAUTH_SECRET$|FINALS_|UPSTASH_|RESEND_|KV_)/.test(name))
    delete process.env[name];
Object.assign(process.env, {
  AMS_API_URL: "https://api.invalid",
  AMS_INTERNAL_API_SECRET: "build-check-only",
});
require("next/dist/server/node-environment");
const assert = require("node:assert/strict");
const { NextRequest } = require("next/server");
const { getSortedRoutes } = require("next/dist/shared/lib/router/utils/sorted-routes");

const UID = "11111111-1111-4111-8111-111111111111";

/** One value for each name in the path. */
function params(path) {
  return Object.fromEntries(
    [...path.matchAll(/\[(\[)?(\.\.\.)?(\w+)\]/g)].map(([, , dots, key]) => [key, dots ? [UID] : UID]),
  );
}

function ask(routeModule, path, method, { query = "", body = "{}" }) {
  const address = path.replace(/\[+.*?\]+/g, UID);
  return routeModule.handle(
    new NextRequest(`https://portal.invalid${address}?${query}`, {
      method,
      ...(method === "GET" || method === "HEAD" ? {} : { body }),
    }),
    {
      params: params(path),
      sharedContext: { buildId: "auth-runtime-check" },
      prerenderManifest: { preview: {} },
      renderOpts: {
        supportsDynamicResponse: true,
        experimental: {},
        waitUntil() {},
        onClose() {},
      },
    },
  );
}

async function main() {
  // Handler checks alone miss failures in Next's global matcher initialization.
  const paths = require("../.next/app-path-routes-manifest.json");
  getSortedRoutes(Object.values(paths));
  console.log("PASS complete compiled route tree");

  const { ASK, METHODS, OPEN, OPEN_FILES, REFUSAL } = await import("./open-routes.mjs");
  let upstream = 0;
  globalThis.fetch = async () => {
    upstream += 1;
    throw new Error("Anonymous request unexpectedly contacted an upstream");
  };

  const routes = Object.entries(paths).filter(([file]) => file.endsWith("/route"));
  const wrong = [];
  let asked = 0;
  // The second time with the sign-in for local work set: a production build
  // must not know it.
  for (const developer of [undefined, "developer"]) {
    if (developer) process.env.AMS_DEV_SUBJECT = developer;
    for (const [file, path] of routes) {
      if (!path.startsWith("/api/")) {
        if (!OPEN_FILES.includes(path)) wrong.push(`${path}: not in the list of open files`);
        continue;
      }
      const { routeModule } = require(`../.next/server/app${file}.js`);
      const methods = METHODS.filter((method) => routeModule.userland[method]);
      if (methods.length === 0) wrong.push(`${path}: no handler found`);
      for (const method of methods) {
        const id = `${method} ${path.slice("/api/".length)}`;
        if (OPEN[id]) continue;
        for (const request of ASK[id] ?? [{}]) {
          upstream = 0;
          asked += 1;
          const response = await ask(routeModule, path, method, request);
          const said = `${id} ${request.query ?? ""}${developer ? " with AMS_DEV_SUBJECT" : ""}`;
          const refusal = REFUSAL[id] ?? 401;
          if (response.status !== refusal || upstream > 0)
            wrong.push(`${said}: ${response.status}, ${upstream} upstream calls`);
          else if (
            refusal === 401 &&
            method !== "HEAD" &&
            typeof (await response.json().catch(() => null))?.error !== "string"
          )
            wrong.push(`${said}: 401 without an error in JSON`);
        }
      }
    }
  }
  assert.deepEqual(wrong, []);
  assert(asked > 150, `only ${asked} requests made`);
  console.log(`PASS ${asked} requests without a sign-in were refused, over ${routes.length} routes`);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
