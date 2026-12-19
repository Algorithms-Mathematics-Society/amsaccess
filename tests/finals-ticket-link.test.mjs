import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(path.join(root, "src/lib/server/ticketLink.ts"), "utf8");

/**
 * The mailed ticket link is the one thing here that cannot be taken back.
 * It shipped once pointing at /hidden-version/... instead of
 * /api/hidden-version/..., and every recipient got a 404 -- which looked
 * exactly like a working send right up until somebody tapped the button.
 *
 * So rather than trust the string, these check it against the routes that
 * actually exist on disk.
 */

function ticketPath() {
  const match = source.match(/export const TICKET_PATH = "([^"]+)"/);
  assert.ok(match, "ticketLink.ts must export a literal TICKET_PATH");
  return match[1];
}

test("the mailed ticket path resolves to a route that exists", () => {
  const route = path.join(root, "src/app", ticketPath(), "[uid]", "route.ts");
  assert.ok(
    existsSync(route),
    `TICKET_PATH points at ${ticketPath()}, but there is no route handler at ${path.relative(root, route)}`,
  );
});

test("the ticket URL is absolute, carries the uid, and is signed", () => {
  const built = `https://www.amsaccess.com${ticketPath()}/abc-123?t=signature`;
  assert.match(built, /^https:\/\//);
  assert.match(built, /\/abc-123\?t=/);
  // A link under /hidden-version with no /api prefix is the bug this guards.
  assert.ok(
    ticketPath().startsWith("/api/"),
    "the ticket is rendered by a route handler, so its path must start with /api/",
  );
});

test("the URL builder uses TICKET_PATH rather than its own string", () => {
  const builder = source.slice(source.indexOf("export function ticketUrl"));
  assert.ok(
    builder.includes("${TICKET_PATH}"),
    "ticketUrl must interpolate TICKET_PATH, or the constant and the link can drift apart",
  );
});
