import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hiddenTools, hiddenToolsFile } from "../../scripts/app-contract.mjs";
import { readSitting } from "../../src/lib/invigilation-incidents.ts";
import { HIDDEN_TOOLS } from "../../src/lib/invigilation-hidden-tools.ts";
import { FIELDS_READ, readDetail } from "../../src/lib/invigilation-tail.ts";

// What the exam app writes crosses into this site as text, so nothing but a
// test can notice that one side reads a field the other never sends. The file
// is a copy of the app's; scripts/app-contract.mjs compares it with the app.
const contract = JSON.parse(readFileSync(new URL("event-contract.json", import.meta.url), "utf8"));

test("every field this site reads is one the app sends", () => {
  const unknown = FIELDS_READ.filter((field) => !contract.tail_fields.includes(field));
  assert.deepEqual(unknown, [], "the app never writes these");
});

test("the app's own examples are read as the contract says", () => {
  for (const { name, detail, fields } of contract.read) {
    const { tail } = readDetail(detail);
    // One broken escape loses its own field here, not the whole line.
    if (name === "a broken sign") assert.deepEqual({ ...tail }, {}, name);
    else assert.deepEqual(tail && { ...tail }, fields, name);
  }
});

/** A line as the app writes it: its sentence, and only fields it really sends. */
function line(kind, sentence, fields) {
  for (const field of Object.keys(fields)) assert(contract.tail_fields.includes(field), field);
  assert(contract.kinds.includes(kind));
  const tail = Object.entries({ id: "3f9a01c2", episode: "77ab12cd90ef", state: "start", at: "2026-12-24T09:41:07Z", run: "a81c02", ...fields })
    .map(([field, value]) => `${field}=${encodeURIComponent(value)}`)
    .join(" ");
  return { uid: "1", kind, detail: `${sentence} [ams1 ${tail}]`, created_at: "2026-12-24T09:41:10Z", has_image: false };
}
const read = (flag) =>
  readSitting({
    started_at: "2026-12-24T09:00:00Z",
    ended_at: null,
    session_status: "active",
    session_uid: "s",
    flags: [flag],
    photos: [],
  });
const background = (key, program, sentence = program) =>
  line("program_open", `${sentence} runs in the background. We do not know whether it was used.`, {
    program,
    key,
    category: "ai_tool",
    place: "background",
    phase: "exam",
    action: "none",
  });

test("a tool made to stay hidden is on the list to read, from the app versions in use", () => {
  assert.ok(Object.keys(HIDDEN_TOOLS).length > 20);
  for (const [key, name] of Object.entries(HIDDEN_TOOLS)) {
    const { toRead, notes } = read(background(key, name));
    assert.deepEqual([toRead.length, notes.length], [1, 0], key);
    assert.equal(toRead[0].level, "look");
    assert.equal(toRead[0].title, `${name} ran in the background`);
    assert.match(toRead[0].extra, /made to stay unseen .* does not prove that it was used\./);
    assert.equal(toRead[0].unknown, "whether it was used");
    assert.match(toRead[0].todo, /^Ask the candidate/);
  }
});

test("a program known by its name alone is said to be only that", () => {
  const { toRead } = read(background("cluely", "Cluely", 'A program called "Cluely"'));
  assert.match(toRead[0].extra, /Only the name matches, so it may be another program\./);
});

test("other programs in the background stay a note without a word about hiding", () => {
  for (const key of ["chatgpt", "ollama", "teamviewer", "", "constructor", "Cluely"]) {
    const { toRead, notes } = read(background(key, "Tool"));
    assert.deepEqual([toRead.length, notes.length], [0, 1], key);
    assert.equal(notes[0].extra, "");
    assert.equal(notes[0].todo, "Nothing on its own.");
  }
});

test("the list of tools is read out of the app's own", () => {
  const list = `
const HIDDEN_HELP: Listed = Listed {
    made_to_hide: true,
    ..AI_TOOL
};
pub const PROGRAMS: &[Listed] = &[
    Listed {
        key: "b_tool",
        name: "B d.o.o.",
        confirmed: true,
        ..HIDDEN_HELP
    },
    // A guess.
    Listed {
        key: "b_tool",
        name: "B d.o.o.",
        ..HIDDEN_HELP
    },
    Listed {
        key: "honest",
        name: "Honest",
        ..AI_TOOL
    },
    Listed {
        key: "a_tool",
        name: "A",
        made_to_hide: true,
        ..REMOTE
    },
];
`;
  const tools = hiddenTools(list);
  assert.deepEqual([...tools.keys()], ["b_tool", "a_tool"]);
  assert.match(hiddenToolsFile(tools), /  a_tool: "A",\n  b_tool: "B d\.o\.o\.",\n\};/);
  assert.throws(() => hiddenTools("something else"), /not understood/);
});
