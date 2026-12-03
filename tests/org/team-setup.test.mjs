import test from "node:test";
import assert from "node:assert/strict";
import {
  teamAction,
  validateTeamBody,
  TEAM_WRITERS,
  parseDrawPreview,
  parseProjectCatalog,
  sameOrganization,
} from "../../src/lib/teamSetup.ts";
import { boundedForm } from "../../src/lib/server/boundedUpload.ts";
const uid = "3fbf9cee-8b6e-4872-947f-c52b46bb572e";
test("proxy route allowlist excludes traversal and unsupported operations", () => {
  assert.equal(teamAction("POST", ["seed"]), "/seed");
  assert.equal(teamAction("POST", ["seed", "preview"]), "/seed/preview");
  const t = "3fbf9cee-8b6e-4872-947f-c52b46bb572e";
  assert.equal(
    teamAction("POST", ["teams", t, "members", t, "absent"]),
    `/teams/${t}/members/${t}/absent`,
  );
  assert.equal(
    teamAction("POST", ["teams", "x", "members", t, "absent"]),
    null,
  );
  assert.equal(teamAction("GET", ["teams", t, "members", t, "absent"]), null);
  assert.deepEqual(
    validateTeamBody("/teams/a/members/b/absent", { absent: true }),
    {
      absent: true,
    },
  );
  assert.throws(() =>
    validateTeamBody("/teams/a/members/b/absent", { absent: "yes" }),
  );
  assert.throws(() =>
    validateTeamBody("/teams/a/members/b/absent", { absent: true, extra: 1 }),
  );
  assert.equal(teamAction("POST", ["unpublish"]), "/unpublish");
  assert.equal(teamAction("GET", ["seed", "preview"]), null);
  assert.equal(teamAction("GET", ["unpublish"]), null);
  assert.equal(teamAction("GET", ["teams"]), "/teams");
  // Read-only feeds for the live monitor; never writable.
  assert.equal(teamAction("GET", ["board"]), "/board");
  assert.equal(teamAction("GET", ["voice-events"]), "/voice-events");
  assert.equal(teamAction("POST", ["board"]), null);
  assert.equal(teamAction("POST", ["voice-events"]), null);
  assert.equal(teamAction("PUT", []), "");
  assert.equal(teamAction("GET", ["benchmarks"]), "/benchmarks");
  assert.equal(teamAction("POST", ["benchmark-input"]), "/benchmark-input");
  assert.equal(teamAction("GET", ["benchmark-input"]), null);
  assert.equal(teamAction("POST", ["benchmarks"]), null);
  for (const action of [
    ["seed", "preview", "extra"],
    [".."],
    ["seed/../../end"],
  ])
    assert.equal(teamAction("POST", action), null);
  assert.equal(teamAction("DELETE", []), null);
});
test("composition routes are reachable, and only in their own shapes", () => {
  // Editing a drawn round used to mean raw SQL. These are the controls that
  // replaced it, so each one is pinned to the method it belongs to.
  const other = "6d1f1a0e-21bb-4f6b-9f1a-3f7d2c5b8e44";
  assert.equal(teamAction("POST", ["teams"]), "/teams");
  assert.equal(teamAction("PATCH", ["teams", uid]), `/teams/${uid}`);
  assert.equal(teamAction("DELETE", ["teams", uid]), `/teams/${uid}`);
  assert.equal(teamAction("GET", ["unplaced"]), "/unplaced");
  assert.equal(
    teamAction("POST", ["teams", uid, "rejudge"]),
    `/teams/${uid}/rejudge`,
  );
  assert.equal(
    teamAction("POST", ["teams", uid, "members"]),
    `/teams/${uid}/members`,
  );
  assert.equal(
    teamAction("PUT", ["teams", uid, "members", other]),
    `/teams/${uid}/members/${other}`,
  );
  assert.equal(
    teamAction("DELETE", ["teams", uid, "members", other]),
    `/teams/${uid}/members/${other}`,
  );
  // Wrong method, or anything that is not a UUID where one belongs.
  assert.equal(teamAction("GET", ["teams", uid]), null);
  assert.equal(teamAction("POST", ["teams", uid]), null);
  assert.equal(teamAction("PATCH", ["teams", ".."]), null);
  assert.equal(teamAction("DELETE", ["teams", uid, "members", ".."]), null);
  assert.equal(teamAction("PATCH", ["teams", uid, "members", other]), null);
  assert.equal(teamAction("POST", ["unplaced"]), null);
});
test("composition bodies are checked before they leave the proxy", () => {
  assert.deepEqual(validateTeamBody("/teams", { name: "  Spare  Parts " }), {
    name: "Spare  Parts",
  });
  assert.deepEqual(validateTeamBody(`/teams/${uid}`, { name: "Reserves" }), {
    name: "Reserves",
  });
  for (const bad of [{}, { name: "" }, { name: "x".repeat(121) }, { name: 7 }])
    assert.throws(() => validateTeamBody("/teams", bad));
  assert.deepEqual(
    validateTeamBody(`/teams/${uid}/members`, { user_uids: [uid] }),
    { user_uids: [uid] },
  );
  for (const bad of [
    { user_uids: [] },
    { user_uids: ["nope"] },
    { user_uids: [uid], extra: 1 },
    { user_uids: uid },
  ])
    assert.throws(() => validateTeamBody(`/teams/${uid}/members`, bad));
});
test("seeding supports 136 players while rejecting ambiguous input", () => {
  const body = {
    source_contest_uid: uid,
    take: 133,
    add_user_uids: [uid],
    method: "banded",
    bands: 4,
    reset: false,
  };
  assert.deepEqual(validateTeamBody("/seed", body), body);
  assert.deepEqual(validateTeamBody("/seed/preview", body), body);
  assert.throws(() => validateTeamBody("/seed/preview", {}));
  for (const bad of [
    { ...body, take: 0 },
    { ...body, take: 2.5 },
    { ...body, method: "random" },
    { ...body, add_user_uids: [uid, uid] },
    { ...body, reset: "false" },
    { ...body, source_contest_uid: "../other" },
    { ...body, extra: true },
  ])
    assert.throws(() => validateTeamBody("/seed", bad));
});
test("project catalog and draw preview reject malformed responses", () => {
  const projects = [{ uid, name: "Example", part_count: 1 }];
  assert.deepEqual(parseProjectCatalog(projects), projects);
  assert.throws(() => parseProjectCatalog([{ uid, name: "Example" }]));
  const preview = {
    team_list: [
      {
        number: 1,
        name: "Team 1",
        members: [
          {
            user_uid: uid,
            username: "tester",
            display_name: null,
            seed_rank: 1,
          },
        ],
      },
    ],
    rank_sums: [1],
    rank_sum_spread: 0,
  };
  assert.deepEqual(parseDrawPreview(preview), preview);
  assert.throws(() => parseDrawPreview({ ...preview, rank_sums: [] }));
  assert.throws(() => parseDrawPreview({ ...preview, team_list: [null] }));
});
test("timeline cannot lock during discussion or after submission deadline", () => {
  const body = {
    project_uid: uid,
    team_size: 4,
    discussion_seconds: 120,
    selection_opens_at: "2026-11-11T12:00:00Z",
    allocation_locks_at: "2026-11-11T12:10:00Z",
    submit_deadline: "2026-11-11T15:00:00Z",
  };
  assert.deepEqual(validateTeamBody("", body), body);
  assert.throws(() =>
    validateTeamBody("", {
      ...body,
      allocation_locks_at: "2026-11-11T12:01:00Z",
    }),
  );
  assert.throws(() =>
    validateTeamBody("", { ...body, submit_deadline: "2026-11-11T12:05:00Z" }),
  );
  assert.throws(() => validateTeamBody("", { ...body, team_size: 6 }));
  assert.equal(TEAM_WRITERS.includes("intern"), false);
});
test("multipart reader bounds chunked input without trusting Content-Length", async () => {
  let cancelled = false;
  const request = new Request("https://example.test", {
    method: "POST",
    duplex: "half",
    body: new ReadableStream({
      pull(c) {
        c.enqueue(new Uint8Array(16));
      },
      cancel() {
        cancelled = true;
      },
    }),
  });
  await assert.rejects(boundedForm(request, 20), /size limit/);
  assert.equal(cancelled, true);
});
test("bounded multipart reader preserves package bytes", async () => {
  const form = new FormData();
  form.set("package", new Blob(["fixture"]), "sample.cxxpkg");
  const parsed = await boundedForm(
    new Request("https://example.test", { method: "POST", body: form }),
    1024,
  );
  assert.equal(await parsed.get("package").text(), "fixture");
});
test("draw sources stay in the team contest's organization", () => {
  const a = { uid: "a", title: "Team", organization_name: "Org A" };
  const b = { uid: "b", title: "Round 1", organization_name: "Org A" };
  const c = { uid: "c", title: "Public", organization_name: "Org B" };
  assert.deepEqual(sameOrganization([a, b, c], "a"), [a, b]);
  // Unknown organization (older API or contest not listed): keep the list.
  assert.deepEqual(sameOrganization([b, c], "a"), [b, c]);
});
