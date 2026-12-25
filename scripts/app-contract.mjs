// Compares what this site knows about the exam app's records with a checkout
// of the app, and with --update brings it up to date.
//
//   node scripts/app-contract.mjs <folder of the app> [--update]
//
// Two things are copied, because no build spans both repositories:
//   tests/app-contract/event-contract.json   the app's own contract file
//   src/lib/invigilation-hidden-tools.ts      the tools its list marks as made
//                                             to stay hidden
// Run it for every release of the app. The tests check this site against the
// copies; only this script can tell that the copies are old.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The keys of the tools the app's list marks as made to stay hidden. */
export function hiddenTools(list) {
  const start = list.indexOf("pub const PROGRAMS: &[Listed] = &[");
  const body = list.slice(start, list.indexOf("\n];", start));
  const found = new Map();
  for (const [, entry] of body.matchAll(/\n {4}Listed \{\n([\s\S]*?)\n {4}\}/g)) {
    if (!/\.\.HIDDEN_HELP|made_to_hide: true/.test(entry)) continue;
    const [, key] = /^ *key: "([a-z0-9_]+)",$/m.exec(entry);
    const [, name] = /^ *name: "([^"]+)",$/m.exec(entry);
    found.set(key, name);
  }
  if (start < 0 || found.size === 0) throw new Error("The app's list was not understood.");
  return found;
}

export function hiddenToolsFile(tools) {
  const lines = [...tools]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, name]) => `  ${key}: ${JSON.stringify(name)},`);
  return `// Written by scripts/app-contract.mjs from the exam app's list of programs.
// Do not edit by hand.

/** Tools made to stay unseen in interviews and exams, by the \`key\` the app sends. */
export const HIDDEN_TOOLS: Readonly<Record<string, string>> = {
${lines.join("\n")}
};
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = process.argv.slice(2).find((word) => !word.startsWith("--"));
  if (!app) {
    console.error("usage: node scripts/app-contract.mjs <folder of the app> [--update]");
    process.exit(2);
  }
  const rust = join(app, "packages", "platform-rs");
  const here = fileURLToPath(new URL("..", import.meta.url));
  const wanted = {
    "tests/app-contract/event-contract.json": readFileSync(
      join(rust, "testdata", "event-contract.json"),
      "utf8",
    ),
    "src/lib/invigilation-hidden-tools.ts": hiddenToolsFile(
      hiddenTools(readFileSync(join(rust, "src", "program_watch", "list.rs"), "utf8")),
    ),
  };
  let old = 0;
  for (const [file, text] of Object.entries(wanted)) {
    let now = "";
    try {
      now = readFileSync(join(here, file), "utf8");
    } catch {
      // Not copied yet.
    }
    if (now === text) console.log(`same     ${file}`);
    else if (process.argv.includes("--update")) {
      writeFileSync(join(here, file), text);
      console.log(`updated  ${file}`);
    } else {
      old += 1;
      console.log(`DIFFERS  ${file}`);
    }
  }
  process.exitCode = old ? 1 : 0;
}
