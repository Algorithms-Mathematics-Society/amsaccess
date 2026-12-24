import assert from "node:assert/strict";
import test from "node:test";
import { lengthLabel, readSitting } from "./invigilation-incidents.ts";

const START = Date.parse("2026-12-20T04:00:00Z");
const iso = (seconds) => new Date(START + seconds * 1000).toISOString();
let next = 0;
/** An entry as today's API returns it. */
const flag = (seconds, kind, detail = "", has_image = false, more = {}) => ({
  uid: `f${next++}`,
  kind,
  detail,
  created_at: iso(seconds),
  has_image,
  ...more,
});
/** An entry of an app that follows the event contract. */
const tailed = (seconds, kind, fields, more) =>
  flag(
    seconds,
    kind,
    `Sentence. [ams1 id=${(next + 1).toString(16).padStart(8, "0")} at=${iso(seconds)} ${Object.entries(fields)
      .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
      .join(" ")}]`,
    false,
    more,
  );
const sitting = (flags, more = {}) =>
  readSitting({
    started_at: iso(0),
    ended_at: iso(10_800),
    session_status: "submitted",
    session_uid: "s",
    flags,
    incidents: [],
    photos: [],
    ...more,
  });
const every = (from, to, step, make) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) =>
    make(from + i * step),
  );
const titles = (rows) => rows.map((row) => row.title);

test("an ordinary Windows start is five setup notes and nothing to read", () => {
  const result = sitting([
    flag(0, "readiness_report_delivered"),
    flag(1, "capture_advisory"),
    flag(1, "registry_lockdown_advisory"),
    flag(1, "network_lockdown_not_applicable"),
    flag(2, "media_initial_state"),
  ]);
  assert.equal(result.setup.length, 5);
  assert.deepEqual([result.toRead, result.notes, result.checks], [[], [], []]);
});

test("their own copy and paste is a note, never a red line", () => {
  const flags = every(60, 60 + 39 * 120, 120, (at) => [
    flag(at, "clipboard_copy", at % 240 ? "Editor cut" : "Editor copy"),
    flag(at + 3, "clipboard_paste", "Internal paste"),
    flag(at, "clipboard_write", "text"),
  ]).flat();
  const result = sitting(flags);
  assert.deepEqual(result.toRead, []);
  assert.deepEqual(titles(result.notes).sort(), [
    "Copied or pasted their own code in the editor, 80 times",
    "The clipboard changed, 40 times",
  ]);
  assert.equal(
    titles(sitting([flag(9, "clipboard_copy", "Statement copy")]).notes)[0],
    "Copied text from the problem statement",
  );
});

test("a phone in view for ten minutes is one row with its pictures", () => {
  const { toRead } = sitting(
    every(600, 1200, 5, (at) =>
      flag(at, "object_suspected", "possible cell phone in frame", true),
    ),
  );
  assert.equal(toRead.length, 1);
  assert.equal(toRead[0].title, "Something that looks like a phone for 10 min");
  assert.equal(toRead[0].entries, 121);
  assert.equal(toRead[0].pictures.length, 121);
  assert.equal(toRead[0].level, "look");
});

test("a dark room flickers into one row, not 180", () => {
  const { toRead } = sitting(
    every(0, 3600, 20, (at) => flag(at, "face_missing", "", true)),
  );
  assert.equal(toRead.length, 1);
  assert.equal(toRead[0].entries, 181);
  assert.equal(toRead[0].title, "No face in the picture, 181 times");
  assert.equal(toRead[0].seconds, null);
  assert.match(toRead[0].honest, /scratch paper/);
});

test("two absences are two times, never a length nobody measured", () => {
  // App 6.0.1 writes once per absence, after 15 s, and never says it ended.
  // The second one may have lasted 40 minutes.
  const { toRead, notes } = sitting([
    flag(600, "face_missing", "presence check: 0 face(s) over 3 samples", true),
    flag(620, "face_missing", "presence check: 0 face(s) over 3 samples", true),
  ]);
  assert.deepEqual(notes, []);
  assert.equal(toRead[0].title, "No face in the picture, 2 times");
  assert.equal(toRead[0].seconds, null);
  assert.match(toRead[0].extra, /did not say how long/);
  assert.equal(toRead[0].pictures.length, 2);
});

test("the time between two uploads is not the length of an absence", () => {
  for (const kind of [
    "focus_loss",
    "workstation_locked",
    "multiple_faces",
    "screen_share_detected",
    "clipboard_paste",
    "a_new_kind",
  ]) {
    const { toRead, notes } = sitting([
      flag(100, kind, "x", false, { severity: "warning" }),
      flag(105, kind, "x", false, { severity: "warning" }),
    ]);
    const [row] = [...toRead, ...notes];
    assert.equal(row.seconds, null, kind);
    assert.doesNotMatch(row.title, / for \d/, kind);
  }
  const { toRead } = sitting([
    flag(100, "focus_loss", "window_blur"),
    flag(105, "focus_loss", "window_blur"),
  ]);
  assert.equal(toRead[0].title, "The exam window was not in front");
  assert.match(toRead[0].extra, /did not say how long/);
  assert.doesNotMatch(toRead[0].todo, /length decides/);
});

test("a length the app gave so far is said to be the least", () => {
  const { toRead } = sitting([
    flag(100, "focus_loss", "window_blur"),
    flag(130, "focus_loss_persistent", "away 30s"),
  ]);
  assert.equal(toRead[0].title, "The exam window was not in front for 30 s");
  assert.match(toRead[0].extra, /at least this long. No end was reported/);
});

test("a phone put away in between is not counted as in view", () => {
  // The app looks every 5 s and writes only when it sees one.
  const { toRead } = sitting(
    [100, 105, 110, 135, 140].map((at) =>
      flag(at, "object_suspected", "possible cell phone in frame", true),
    ),
  );
  assert.equal(toRead.length, 1);
  assert.equal(toRead[0].seconds, 15);
});

test("no camera for three hours is one check that could not look", () => {
  const { toRead, notes, checks } = sitting(
    every(30, 10_770, 60, (at) => flag(at, "presence_unavailable")),
  );
  assert.deepEqual([toRead, notes], [[], []]);
  assert.equal(checks.length, 1);
  assert.equal(checks[0].label, "Camera");
  assert.equal(checks[0].state, "blind");
  assert.deepEqual(checks[0].gaps, [
    { from: START + 30_000, to: START + 10_770_000, reason: checks[0].gaps[0].reason },
  ]);
});

test("a camera switched off and on again says from when to when", () => {
  const { checks } = sitting([
    flag(600, "media_toggle", "Camera turned off by contestant"),
    flag(900, "media_toggle", "Camera turned on by contestant"),
    flag(950, "media_toggle", "Microphone turned off by contestant"),
  ]);
  assert.equal(checks.length, 1);
  assert.deepEqual(
    checks[0].gaps.map(({ from, to }) => [from - START, to - START]),
    [[600_000, 900_000]],
  );
});

test("a Windows switch written three times is one row with its length", () => {
  const { toRead, checks } = sitting([
    flag(100, "focus_loss", "window_blur"),
    flag(101, "focus_loss", "chrome.exe"),
    flag(131, "focus_loss_persistent", "chrome.exe, away 30s"),
    flag(142, "focus_resumed", "away 41s"),
  ]);
  assert.deepEqual(titles(toRead), ["Chrome was in front of the exam for 41 s"]);
  assert.equal(toRead[0].entries, 4);
  assert.deepEqual([checks[0].label, checks[0].state], ["Leaving the exam window", "seen"]);
});

test("one update message is a note; the same three times is worth a look", () => {
  const popup = (at) => [
    flag(at, "focus_loss", "wuauclt.exe"),
    flag(at + 2, "focus_resumed", "away 1s"),
  ];
  assert.equal(sitting(popup(100)).notes.length, 1);
  const often = sitting([popup(100), popup(200), popup(300)].flat());
  assert.deepEqual(titles(often.toRead), [
    "Windows Update was in front of the exam, 3 times, 3 s together",
  ]);
  // Nobody reported an end: it could have been long.
  assert.equal(sitting([flag(5, "focus_loss", "native_focus_lost")]).toRead.length, 1);
});

test("three processes of one program, then two, stay one row", () => {
  const { toRead } = sitting([
    flag(100, "blocked_app_started", "ms-teams.exe, ms-teams.exe, ms-teams.exe"),
    flag(160, "blocked_app_resolved", "ms-teams.exe, ms-teams.exe, ms-teams.exe"),
    flag(160, "blocked_app_started", "ms-teams.exe, ms-teams.exe"),
    flag(400, "blocked_app_resolved", "ms-teams.exe, ms-teams.exe"),
  ]);
  assert.deepEqual(titles(toRead), [
    "Microsoft Teams was running during the exam for 5 min",
  ]);
  assert.equal(toRead[0].times, 1);
});

test("a second program does not restart the first", () => {
  const { toRead } = sitting([
    flag(100, "blocked_app_started", "obs64.exe"),
    flag(200, "blocked_app_resolved", "obs64.exe"),
    flag(200, "blocked_app_started", "obs64.exe, anydesk.exe"),
    flag(500, "blocked_app_resolved", "obs64.exe, anydesk.exe"),
  ]);
  assert.deepEqual(titles(toRead).sort(), [
    "AnyDesk was running during the exam for 5 min",
    "OBS Studio was running during the exam for 7 min",
  ]);
});

test("a wobbling monitor cable is one row", () => {
  const { toRead, notes } = sitting(
    [0, 10, 20, 30, 40].flatMap((at) => [
      flag(100 + at, "display_configuration_changed", "Displays connected: 1 before, 2 now"),
      flag(103 + at, "extra_display", "2 screens connected during the exam"),
      flag(106 + at, "display_configuration_changed", "Displays connected: 2 before, 1 now"),
    ]),
  );
  assert.equal(toRead.length, 1);
  assert.equal(toRead[0].entries, 15);
  assert.match(toRead[0].title, /^A second screen was connected, 5 times/);
  assert.deepEqual(notes, []);
});

test("a remote desktop stands before three hundred other entries", () => {
  const { toRead } = sitting([
    ...every(0, 3000, 10, (at) => flag(at, "clipboard_paste", "Internal paste")),
    ...every(0, 1200, 20, (at) => flag(at, "face_missing", "", true)),
    flag(2000, "remote_session_started", "x"),
    flag(2060, "remote_session_ended", "x"),
  ]);
  assert.equal(toRead[0].level, "first");
  assert.match(toRead[0].title, /remote desktop for 1 min$/);
});

test("sleep is told once although three places report it", () => {
  const { notes, toRead, help } = sitting(
    [flag(700, "system_sleep", "The computer was asleep for 95s during the exam")],
    {
      incidents: [
        {
          uid: "h1",
          category: "system_sleep",
          message: "The Windows computer went to sleep and was asleep for 95s",
          status: "open",
          created_at: iso(712),
          resolved_at: null,
        },
        {
          uid: "h2",
          category: "camera_not_detected",
          message: "My camera is black",
          status: "open",
          created_at: iso(720),
          resolved_at: null,
        },
      ],
    },
  );
  assert.deepEqual(titles(notes), ["The computer was asleep for 2 min"]);
  assert.equal(notes[0].times, 1);
  assert.deepEqual(toRead, []);
  assert.deepEqual(help.map((item) => item.uid), ["h2"]);
});

test("an app report is still shown when its own entry never arrived", () => {
  const { toRead } = sitting([], {
    incidents: [
      {
        uid: "h1",
        category: "blocked_app_started",
        message: "TeamViewer.exe",
        status: "open",
        created_at: iso(712),
        resolved_at: null,
      },
    ],
  });
  assert.deepEqual(titles(toRead), ["TeamViewer was running during the exam"]);
  assert.equal(toRead[0].extra, "No end was reported.");
});

test("a kind without words is shown quietly, and louder when the app says so", () => {
  const quiet = sitting([
    flag(1, "brand_new_thing", "<img src=x onerror=alert(1)>"),
    flag(900, "brand_new_thing"),
    flag(2, "constructor"),
  ]);
  assert.deepEqual(titles(quiet.notes), [
    "Not described yet: brand new thing, 2 times",
    "Not described yet: constructor",
  ]);
  const loud = sitting([flag(1, "brand_new_thing", "", false, { severity: "critical" })]);
  assert.equal(loud.toRead[0].level, "look");
});

test("the server's own default weight does not lift an unknown kind", () => {
  // The server stores "warning" when the app gave no weight.
  const { toRead, notes } = sitting([
    flag(5, "a_new_kind", "x", false, { severity: "warning" }),
  ]);
  assert.deepEqual([toRead.length, notes.length], [0, 1]);
});

test("a camera that was off from the start is a check that could not look", () => {
  const off = sitting([
    flag(2, "media_initial_state", "camera off, microphone off"),
    flag(600, "media_toggle", "Camera turned on by contestant"),
  ]);
  assert.deepEqual(off.setup[0].wrote, ["camera off, microphone off"]);
  assert.equal(off.checks[0].label, "Camera");
  assert.deepEqual(
    off.checks[0].gaps.map(({ from, to }) => [from - START, to - START]),
    [[2000, 600_000]],
  );
  assert.deepEqual(off.blind[0].wrote, [
    "camera off, microphone off",
    "Camera turned on by contestant",
  ]);
  const on = sitting([flag(2, "media_initial_state", "camera on, microphone off")]);
  assert.deepEqual([on.checks, on.blind], [[], []]);
});

test("every row keeps all its pictures and every sentence of the app", () => {
  const all = sitting(
    every(0, 3600, 60, (at) =>
      flag(at, "network_lockdown_failed", `pfctl: try ${at}`, at === 60),
    ),
  );
  assert.equal(all.blind.length, 1);
  assert.equal(all.blind[0].wrote.length, 61);
  assert.equal(all.blind[0].pictures.length, 1);
});

test("contract: a window behind is a note, in front it is worth a look", () => {
  const chrome = { program: "Google Chrome", key: "chrome", category: "browser", phase: "exam" };
  const { toRead, notes } = sitting([
    tailed(100, "program_open", { ...chrome, episode: "aaaaaaaaaaaa", state: "start", place: "behind" }),
    tailed(200, "program_in_front", { ...chrome, episode: "bbbbbbbbbbbb", state: "start", place: "front" }),
    tailed(241, "program_in_front", { ...chrome, episode: "bbbbbbbbbbbb", state: "end", seconds: 41 }),
    tailed(400, "program_open", { ...chrome, episode: "aaaaaaaaaaaa", state: "end", seconds: 300, ended_by: "closed" }),
  ]);
  assert.deepEqual(titles(toRead), ["Google Chrome was in front of the exam for 41 s"]);
  assert.equal(toRead[0].unknown, "what was open in it");
  assert.equal(toRead[0].ownTime, true);
  assert.deepEqual(titles(notes), ["Google Chrome was open behind the exam for 5 min"]);
});

test("contract: remote, AI and hidden tools", () => {
  const one = (kind, fields) => {
    const r = sitting([tailed(10, kind, { state: "start", program: "Tool", phase: "exam", ...fields })]);
    const row = [...r.toRead, ...r.notes][0];
    return [row.level, row.title, row.extra];
  };
  assert.deepEqual(one("program_open", { category: "remote", place: "background" }), [
    "note",
    "Tool ran in the background",
    "",
  ]);
  assert.equal(one("program_in_front", { category: "remote", place: "front" })[0], "first");
  assert.equal(one("program_in_front", { category: "browser", place: "on_top" })[1], "Tool lay on top of the exam");
  const hidden = one("program_open", { category: "ai_tool", place: "background", made_to_hide: "yes" });
  assert.equal(hidden[0], "look");
  assert.match(hidden[2], /made to stay unseen in interviews and exams/);
  assert.equal(
    one("program_open", { category: "browser", phase: "entry", action: "could_not_close" })[1],
    "Tool could not be closed before the start",
  );
});

test("contract: the same event twice counts once", () => {
  const twice = tailed(10, "program_in_front", { state: "single", seconds: 5, program: "Slack", episode: "cccccccccccc" });
  const { toRead } = sitting([twice, { ...twice, uid: "again" }]);
  assert.equal(toRead[0].entries, 1);
  assert.equal(toRead[0].title, "Slack was in front of the exam for 5 s");
});

test("contract: seen, nothing seen, could not look", () => {
  const run = { run: "a81c02" };
  const { checks, coverageReported, silentAfter } = sitting([
    tailed(120, "check_coverage", { ...run, checks: "programs:100/120,face:120/120", final: "no" }),
    tailed(10_800, "check_coverage", {
      ...run,
      checks: "programs:10700/10800,windows_above:0/10800,face:6000/10800,phone:10800/10800,made_up:1/1",
      final: "yes",
    }),
    tailed(5, "check_unavailable", { check: "windows_above", reason: "not_supported", state: "single", episode: "dddddddddddd" }),
    tailed(600, "check_unavailable", { check: "face", reason: "timed_out", state: "start", episode: "eeeeeeeeeeee" }),
    tailed(5400, "check_unavailable", { check: "face", reason: "timed_out", state: "end", episode: "eeeeeeeeeeee" }),
    flag(900, "multiple_faces", "", true),
    tailed(7, "check_unavailable", { check: "evil", reason: "constructor", state: "single" }),
  ]);
  assert.equal(coverageReported, true);
  assert.equal(silentAfter, null);
  assert.deepEqual(
    checks.map((c) => [c.check, c.state]),
    [["programs", "nothing"], ["windows_above", "blind"], ["face", "seen"], ["phone", "nothing"]],
  );
  assert.deepEqual(checks[1].gaps, [
    { from: null, to: null, reason: "this kind of computer does not allow it" },
  ]);
  // Seen, and blind for a part: both are told.
  assert.deepEqual(checks[2].gaps.map((g) => [g.from - START, g.to - START]), [[600_000, 5_400_000]]);
});

// Without a picture nothing else can look, and only the camera says why.
const cameraOff = (from, to, more = {}) => {
  const fields = { check: "camera", reason: "switched_off", episode: "cccccccccccc", run: "b0b0b0", ...more };
  return [
    tailed(from, "check_unavailable", { ...fields, state: "start" }),
    ...(to === null ? [] : [tailed(to, "check_unavailable", { ...fields, state: "end" })]),
  ];
};
const coverage = (at, checks, more = {}) =>
  tailed(at, "check_coverage", { run: "b0b0b0", checks, final: "yes", ...more });
const reasonsOf = (checks) =>
  Object.fromEntries(checks.map((row) => [row.check, row.gaps.map((gap) => gap.reason)]));

test("contract: a camera that was off says so for face, phone and photos too", () => {
  const { checks } = sitting([
    ...cameraOff(151, 237),
    coverage(237, "camera:151/237,face:151/237,phone:148/237,photos:120/237,programs:237/237"),
  ]);
  const off = "the camera was off, which the candidate may do";
  assert.deepEqual(reasonsOf(checks), {
    programs: [],
    camera: ["it was switched off, which the candidate may do"],
    face: [off],
    phone: [off],
    photos: [off],
  });
  assert.deepEqual(
    checks.find((row) => row.check === "face").gaps.map(({ from, to }) => [from - START, to - START]),
    [[151_000, 237_000]],
  );
});

test("contract: the camera explains no more than the time it was off", () => {
  const { checks } = sitting([
    ...cameraOff(600, 900),
    coverage(3600, "camera:3300/3600,face:1000/3600,phone:3300/3600"),
  ]);
  const reasons = reasonsOf(checks);
  assert.deepEqual(reasons.face, [
    "the camera was off, which the candidate may do",
    "for the rest the reason is not known",
  ]);
  assert.deepEqual(reasons.phone, ["the camera was off, which the candidate may do"]);
  // Off in one start of the app explains nothing about another one.
  const other = sitting([
    ...cameraOff(600, 900),
    coverage(1000, "camera:700/1000,face:700/1000"),
    coverage(3000, "camera:1000/1000,face:100/1000", { run: "c0c0c0" }),
  ]);
  assert.deepEqual(reasonsOf(other.checks).face, [
    "the camera was off, which the candidate may do",
    "for the rest the reason is not known",
  ]);
  // Nobody said anything about the camera: then nobody knows.
  const silent = sitting([coverage(3600, "camera:3600/3600,face:1000/3600")]);
  assert.deepEqual(reasonsOf(silent.checks).face, ["the reason is not known"]);
  // It has a reason of its own.
  const own = sitting([
    ...cameraOff(600, 900),
    tailed(1, "check_unavailable", { check: "face", reason: "start_failed", state: "start", episode: "f", run: "b0b0b0" }),
    coverage(3600, "camera:3300/3600,face:0/3600"),
  ]);
  assert.deepEqual(reasonsOf(own.checks).face, ["it did not start"]);
});

test("contract: a camera without a picture is not said to be switched off", () => {
  const { checks } = sitting([
    ...cameraOff(600, null, { reason: "device_missing" }),
    coverage(3600, "camera:600/3600,face:600/3600"),
  ]);
  assert.deepEqual(reasonsOf(checks).face, ["the camera gave no picture"]);
  assert.equal(checks.find((row) => row.check === "face").gaps[0].to, null);
});

test("a hole in the photos says when the camera was off for all of it", () => {
  const photos = [0, 120, 1300, 1420, 2600].map((s) => ({ captured_at: iso(s) }));
  const { photoGaps } = sitting(
    [...cameraOff(150, 1250), ...cameraOff(1500, 1700, { episode: "dddddddddddd" }), coverage(2600, "camera:1300/2600")],
    { photos, ended_at: iso(2600) },
  );
  assert.deepEqual(
    photoGaps.map(({ minutes, reason }) => [minutes, reason]),
    [[20, "the camera was off, which the candidate may do"], [20, ""]],
  );
});

test("contract: a person bent over paper is a note that accuses nobody", () => {
  const episode = { episode: "abababababab" };
  const start = tailed(900, "face_not_visible", { ...episode, state: "start" }, { severity: "info" });
  const running = sitting([start]);
  assert.deepEqual([running.toRead, running.checks], [[], []]);
  assert.equal(running.notes[0].title, "A person was there, but the face could not be seen");
  assert.match(running.notes[0].honest, /paper/);
  assert.equal(running.notes[0].extra, "");
  const over = sitting([
    start,
    tailed(2100, "face_not_visible", { ...episode, state: "end", seconds: "1200", times: "1" }, { severity: "info" }),
  ]);
  assert.deepEqual([over.toRead, over.checks], [[], []]);
  assert.deepEqual(titles(over.notes), [
    "A person was there, but the face could not be seen for 20 min",
  ]);
});

test("contract: one program that gave no answer does not blind the whole check", () => {
  const silent = (seconds, more) =>
    tailed(seconds, "check_unavailable", { check: "programs", reason: "cannot_tell", state: "single", ...more });
  const { checks } = sitting([
    silent(60, {}),
    silent(90, { program: "Zoom", key: "zoom" }),
    tailed(95, "check_unavailable", { check: "remote_session", reason: "cannot_tell", state: "single" }),
    tailed(10_800, "check_coverage", { checks: "programs:10800/10800", final: "yes" }),
  ]);
  const programs = checks.find((row) => row.check === "programs");
  assert.equal(programs.state, "nothing");
  assert.deepEqual(programs.gaps, [
    { from: START + 60_000, to: null, reason: "a program did not say whether it has a window open", one: true },
    { from: START + 90_000, to: null, reason: "Zoom did not say whether it has a window open", one: true },
  ]);
  // Without a window, the remote desktop check keeps its own sentence.
  const remote = checks.find((row) => row.check === "remote_session");
  assert.match(remote.gaps[0].reason, /^a remote-control program ran without a window/);
});

test("an older app never gets the answer nothing seen", () => {
  const { checks, coverageReported } = sitting([flag(5, "multiple_faces")]);
  assert.equal(coverageReported, false);
  assert(!checks.some((check) => check.state === "nothing"));
});

test("an app that stopped reporting says since when", () => {
  const { silentAfter } = sitting([
    tailed(3600, "check_coverage", { run: "a", checks: "face:3600/3600", final: "no" }),
  ]);
  assert.equal(silentAfter, START + 3_600_000);
});

test("a clock that runs ahead does not move an entry", () => {
  const late = flag(100, "program_in_front", `x [ams1 state=single seconds=9 program=Slack at=${iso(90_000)}]`);
  const { toRead } = sitting([late]);
  assert.equal(toRead[0].start, START + 100_000);
  assert.equal(toRead[0].ownTime, false);
});

test("who keeps silent about the checks: the server, the app or a lost report", () => {
  assert.equal(sitting([]).noCoverage, "server");
  assert.equal(sitting([], { checks: [] }).noCoverage, "app");
  assert.equal(
    sitting([tailed(1, "exam_app_started", { run: "a" })], { checks: [] }).noCoverage,
    "report",
  );
  assert.equal(
    sitting([], {
      checks: [tailed(9, "check_coverage", { run: "a", checks: "programs:9/9" })],
    }).noCoverage,
    null,
  );
});

test("broken rows do not break the page", () => {
  const { notes } = sitting([null, {}, { uid: "a", kind: 4 }, flag(1, "space_changed", null), { ...flag(2, "space_changed"), created_at: "never" }]);
  assert.equal(notes.length >= 1, true);
});

test("ten thousand entries are read quickly", () => {
  const flags = every(0, 9_999, 1, (at) => flag(at, at % 2 ? "object_suspected" : "clipboard_paste", "Internal paste"));
  const before = performance.now();
  const { toRead, notes } = sitting(flags);
  assert(performance.now() - before < 2_000);
  assert.equal(toRead.length + notes.length, 2);
});

test("lengths are said the way people say them", () => {
  assert.deepEqual([5, 59, 60, 3599, 3600, 4260].map(lengthLabel), [
    "5 s", "59 s", "1 min", "1 h", "1 h", "1 h 11 min",
  ]);
});

test("longest first, and one picture without a length is not longer than five minutes", () => {
  const { toRead } = sitting([
    flag(8000, "face_missing", "presence check: 0 face(s) over 3 samples", true),
    ...every(4200, 4500, 5, (s) =>
      flag(s, "object_suspected", "possible cell phone in frame", true),
    ),
  ]);
  assert.deepEqual(toRead.map((row) => row.topic), ["phone", "no_face"]);
});
