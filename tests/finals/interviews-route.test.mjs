import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as body from "../../src/lib/server/body.ts";

// The slot page signs a finalist in with the slip credential (its own
// cookie) and keys their booking as `participant:<uid>`. The API the page's
// buttons call has to accept that same identity and use that same key, or a
// finalist sees the slots and can never book one.
function route({ staff = null, finalist = null, eligible = true }) {
  const claims = [];
  const reads = [];
  const limits = [];
  const context = {
    exports: {},
    require(name) {
      if (name === "next/server")
        return {
          NextResponse: {
            json: (data, options) => ({ data, status: 200, ...options }),
          },
        };
      if (name === "@/lib/server/session")
        return { requireSubject: async () => staff };
      if (name === "@/lib/server/finalsSession")
        return { getFinalist: async () => finalist };
      if (name === "@/lib/server/rateLimit")
        return {
          checkRequestRateLimitAsync: async (_request, policy, _parts, uid) => {
            limits.push([policy, uid]);
            return { limited: false, remaining: 1, retryAfter: 1 };
          },
        };
      if (name === "@/lib/server/finalsAccess")
        return {
          // The page's resolver: finalist first, then staff.
          getAccess: async (subject) =>
            finalist
              ? {
                  key: `participant:${finalist.uid}`,
                  label: finalist.loginId,
                  eligible,
                  listEmpty: false,
                }
              : subject
                ? {
                    key: `subject:${subject}`,
                    label: "staff@x.org",
                    eligible,
                    listEmpty: false,
                  }
                : null,
          // The staff-only resolver the route used to call.
          getFinalistAccess: async () => ({
            email: "staff@x.org",
            eligible,
            listEmpty: false,
          }),
        };
      if (name === "@/lib/server/interviewStore")
        return {
          claimSlot: async (key, slotId) => {
            claims.push([key, slotId]);
            return { ok: true, slotId };
          },
          getParticipantState: async (key) => {
            reads.push(key);
            return { slots: [], taken: {}, mySlotId: null, myMeetLink: null };
          },
        };
      if (name === "@/lib/server/body") return body;
      throw Error(name);
    },
  };
  const source = readFileSync(
    new URL("../../src/app/api/finals/interviews/route.ts", import.meta.url),
    "utf8",
  );
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    context,
  );
  return { ...context.exports, claims, reads, limits };
}

const post = (slotId) =>
  new Request("https://test/api/finals/interviews", {
    method: "POST",
    body: JSON.stringify({ slotId }),
  });
const finalist = {
  uid: "u-41",
  loginId: "ams-0412",
  displayName: "A Finalist",
};

test("a finalist signed in with the slip credential can read and book", async () => {
  const api = route({ finalist });
  const read = await api.GET(new Request("https://test/api/finals/interviews"));
  assert.equal(read.status, 200);
  assert.deepEqual(api.reads, ["participant:u-41"]);

  const booked = await api.POST(post("2000-A"));
  assert.equal(booked.status, 200);
  assert.deepEqual(api.claims, [["participant:u-41", "2000-A"]]);
  // Limited per person, not per shared campus address.
  assert.deepEqual(
    api.limits.map(([, uid]) => uid),
    ["participant:u-41", "participant:u-41"],
  );
});

test("staff book under the key the slot page reads back", async () => {
  const api = route({ staff: "cognito-sub" });
  assert.equal((await api.POST(post("2015-B"))).status, 200);
  assert.deepEqual(api.claims, [["subject:cognito-sub", "2015-B"]]);
  await api.GET(new Request("https://test/api/finals/interviews"));
  assert.deepEqual(api.reads, ["subject:cognito-sub"]);
});

test("nobody signed in is refused before anything is read; unlisted callers are 403", async () => {
  const anonymous = route({});
  assert.equal((await anonymous.GET(new Request("https://test"))).status, 401);
  assert.equal((await anonymous.POST(post("2000-A"))).status, 401);
  assert.deepEqual(
    [anonymous.reads, anonymous.claims, anonymous.limits],
    [[], [], []],
  );

  const unlisted = route({ finalist, eligible: false });
  assert.equal((await unlisted.GET(new Request("https://test"))).status, 403);
  assert.equal((await unlisted.POST(post("2000-A"))).status, 403);
  assert.deepEqual([unlisted.reads, unlisted.claims], [[], []]);
});
