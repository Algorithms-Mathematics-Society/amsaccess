import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ABOUT_CHECKS,
  gateCheckLabel,
  isAppReport,
  KINDS,
  programName,
  TOPICS,
} from "./invigilation-words.ts";

const contract = JSON.parse(
  readFileSync(new URL("../../tests/app-contract/event-contract.json", import.meta.url), "utf8"),
);

/**
 * Every kind an exam app can send: the page, the native part on Windows,
 * macOS and Linux, versions 5 and 6. The kinds of the event contract come from
 * the copy of the app's own file. An older kind, or one the app sends beside
 * its contract, belongs here first; the tests below then ask for its words.
 */
const BESIDE_THE_CONTRACT = `
  face_missing multiple_faces object_suspected presence_ok
  presence_skipped_camera_off presence_unavailable presence_monitor_unavailable
  object_monitor_unavailable media_initial_state media_toggle
  focus_loss focus_lost focus_resumed focus_loss_persistent
  focus_episode_unresolved_at_session_end workstation_locked session_switched
  system_dialog_foreground space_changed fullscreen_reasserted
  always_on_top_reasserted
  clipboard_copy clipboard_paste clipboard_paste_blocked clipboard_write
  clipboard_external_write clipboard_capture_image injected_input
  extra_display display_configuration_changed blocked_app_started
  blocked_app_resolved remote_session_started remote_session_ended
  system_sleep system_woke keyboard_hook_degraded keyboard_lockdown_lost
  keyboard_tap_passed keyboard_hook_recovered keyboard_lockdown_restored
  keyboard_tap_restored keyboard_tap_reenabled keyboard_lockdown_advisory
  kiosk_presentation_degraded registry_lockdown_advisory capture_advisory
  network_lockdown_not_applicable network_lockdown_engaged
  readiness_report_delivered webview_policy_present desktop_setting_kept
  network_lockdown_failed network_lockdown_degraded network_lockdown_restored
  network_lockdown_unconfirmed readiness_report_delivery_failed api_unreachable
  device_storage_full display_monitoring_unavailable display_monitoring_delayed
  power_monitoring_unavailable lockdown_failed lockdown_cleanup_failed
  lockdown_restore_pending lockdown_restore_completed lockdown_restore_failed
  organizer_override_applied onboarding_policy_warning
  face_verification_fallback face_detection_fallback face_capture_saved
  face_capture_rejected screen_share_detected screen_recorder_running
  screen_capture_capable_app_running
  face_not_visible
`
  .trim()
  .split(/\s+/);
const SENT = [...contract.kinds, ...BESIDE_THE_CONTRACT];

test("every kind the app can send has words", () => {
  const without = SENT.filter(
    (kind) => !Object.hasOwn(KINDS, kind) && !ABOUT_CHECKS.has(kind),
  );
  assert.deepEqual(without, []);
  const unlisted = [...Object.keys(KINDS), ...ABOUT_CHECKS].filter(
    (kind) => !SENT.includes(kind),
  );
  assert.deepEqual(unlisted, [], "add the kind to the list above as well");
  assert.equal(new Set(SENT).size, SENT.length, "a kind is in the contract or beside it");
});

test("no topic is left without its sentences, and none accuses", () => {
  const facts = {
    name: "Program",
    seconds: 10,
    times: 1,
    severity: "",
    field: () => "",
  };
  for (const [name, topic] of Object.entries(TOPICS)) {
    const title =
      typeof topic.title === "function" ? topic.title(facts) : topic.title;
    const level =
      typeof topic.level === "function" ? topic.level(facts) : topic.level;
    assert(title.length > 5, name);
    const todo = typeof topic.todo === "function" ? topic.todo(facts) : topic.todo;
    assert(topic.honest && todo, name);
    if (level === "first" || level === "look") assert(topic.unknown, name);
    if (level === "blind") assert(topic.reason && topic.check, name);
    const words = [title, topic.unknown, topic.honest, todo].join(" ");
    assert.doesNotMatch(
      words,
      /violation|suspicio|cheat|guilt|risk|offen[cs]e|_|[\u2013\u2014]/i,
      name,
    );
  }
});

test("blank scratch paper is never a sign of anything", () => {
  assert.match(TOPICS.no_face.honest, /scratch paper, which is allowed/);
  assert(!SENT.some((kind) => /paper/.test(kind)));
});

test("only what the app files by itself is an app report", () => {
  for (const category of [
    "blocked_app_started",
    "blocked_app_resolved",
    "media_toggle_on",
    "media_toggle_off",
    "system_sleep",
  ])
    assert.equal(isAppReport(category), true);
  // Anything else, also something new, is treated as a person asking.
  for (const category of ["camera_not_detected", "other", "", "new_thing", null, 3])
    assert.equal(isAppReport(category), false);
});

test("file names and check names become names people know", () => {
  assert.equal(programName("ms-teams.exe"), "Microsoft Teams");
  assert.equal(programName("TeamViewer"), "TeamViewer");
  assert.equal(programName("strange.exe"), "strange.exe");
  assert.equal(programName("constructor"), "constructor");
  assert.equal(gateCheckLabel("restricted_apps"), "programs that must be closed");
  assert.equal(gateCheckLabel("new_check"), "new check");
  assert.equal(gateCheckLabel(null), "unnamed check");
});
