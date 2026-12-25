import { HIDDEN_TOOLS } from "./invigilation-hidden-tools.ts";
import { cleanName, readDetail, type TailField } from "./invigilation-tail.ts";

/**
 * The one place that turns what the exam app records into plain words.
 *
 * Several kinds can describe one thing: "lost", "still lost" and "back" are a
 * single story. So a kind points at a topic, and the topic has the words. A
 * kind nobody described yet is shown as exactly that, quietly; it never looks
 * like an accusation. `invigilation-words.test.mjs` holds the full list of
 * kinds and fails when one has no words.
 *
 * No score and no verdict. A level says how soon a person should look.
 */
export type Level = "first" | "look" | "note" | "setup" | "blind";

export const LEVEL_LABEL: Record<Level, string> = {
  first: "Look first",
  look: "Worth a look",
  note: "Note",
  setup: "Setup",
  blind: "Could not look",
};

export const CHECK_LABEL = {
  programs: "Open programs",
  windows_above: "Windows in front of the exam",
  capture_mark: "Windows hidden from recordings",
  focus: "Leaving the exam window",
  displays: "Second screen",
  mirrored: "Mirrored screen",
  remote_session: "Remote desktop",
  keyboard: "Keyboard block",
  network_block: "Network block",
  capture_guard: "Screen capture block",
  camera: "Camera",
  face: "Face",
  phone: "Phone",
  photos: "Photos",
  clipboard: "Copy and paste",
  sleep: "Sleep",
  event_storage: "Storing the record",
  protection: "Exam protection",
  delivery: "Connection to the server",
} as const;
export type CheckName = keyof typeof CHECK_LABEL;
export const isCheck = (value: string): value is CheckName =>
  Object.hasOwn(CHECK_LABEL, value);

/** Why a check could not look, as the end of a sentence. */
export const REASON: Record<string, string> = {
  not_supported: "this kind of computer does not allow it",
  not_in_this_build: "this version of the app does not have it",
  permission_missing: "the permission for it was missing",
  device_missing: "the device was missing",
  switched_off: "it was switched off, which the candidate may do",
  start_failed: "it did not start",
  timed_out: "it took too long on this computer",
  stopped_answering: "it stopped answering",
  limit_reached: "the app reached its limit of reports",
  other_account: "another account was in use",
  cannot_tell:
    "a remote-control program ran without a window, and we cannot tell whether somebody was connected",
  unknown: "the reason is not known",
};

/** The same for a check that needs the camera, while there was no picture. */
export const WITHOUT_CAMERA = {
  switched_off: "the camera was off, which the candidate may do",
  other: "the camera gave no picture",
} as const;

/** What is known about one incident when its words are chosen. */
export type Facts = {
  name: string;
  /** Null when no end was reported. */
  seconds: number | null;
  times: number;
  /** Fields of the first event, from newer apps only. */
  field: (key: TailField) => string;
  /** The app knows the program by nothing but its name, and says so. */
  nameOnly?: boolean;
  /** From an API that reports it; empty otherwise. */
  severity: string;
};

type Topic = {
  title: string | ((f: Facts) => string);
  level: Level | ((f: Facts) => Level);
  /** "We do not know ..." */
  unknown: string;
  honest: string;
  todo: string | ((f: Facts) => string);
  check?: CheckName;
  /** For a check that could not look: the end of "could not look: ...". */
  reason?: string;
  /** Has its own end event, so it lasts until that arrives. */
  paired?: boolean;
  /** Seconds within which two events are the same occurrence. */
  join?: number;
  /**
   * The app writes at every look while it lasts, looks at most this many
   * seconds apart. Only then do several entries measure a length.
   */
  sampled?: number;
  /** Can last long, and apps up to 6.0 do not always say how long. */
  lasts?: boolean;
  /** A check that failed for a moment, not from then on. */
  moment?: boolean;
  /** Shown as one row however far apart. */
  oneRow?: boolean;
};

const HEAVY = new Set(["ai_tool", "remote", "recorder"]);
const heavy = (f: Facts) => HEAVY.has(f.field("category"));
/** Apps up to 6.1.1 send only the key of such a tool, later ones say it. */
const hiddenTool = (f: Facts) =>
  f.field("made_to_hide") === "yes" || Object.hasOwn(HIDDEN_TOOLS, f.field("key"));

/**
 * What staff should know about a tool that is made to stay hidden, or "".
 * That it ran is a fact; that somebody used it is not.
 */
export const hiddenToolNote = (f: Facts) =>
  !hiddenTool(f)
    ? ""
    : f.nameOnly
      ? "A tool of this name is made to stay unseen in interviews and exams. Only the name matches, so it may be another program."
      : "This tool is made to stay unseen in interviews and exams. That it ran does not prove that it was used.";
const longOrOften = (f: Facts, seconds: number) =>
  f.seconds === null || f.seconds > seconds || f.times >= 3;

const setup = (title: string): Topic => ({
  title,
  level: "setup",
  unknown: "",
  honest: "Written once on an ordinary computer.",
  todo: "Nothing.",
  oneRow: true,
});
const blind = (
  check: CheckName,
  title: string,
  reason: string,
  more: Partial<Topic> = {},
): Topic => ({
  title,
  level: "blind",
  check,
  reason,
  unknown: "what happened during that time",
  honest: "It says something about the computer, not about the candidate.",
  todo: "Do not hold it against the candidate.",
  ...more,
});

export const TOPICS = {
  // Programs and windows, from newer apps.
  program_open: {
    title: (f) =>
      f.field("place") === "background"
        ? `${f.name} ran in the background`
        : f.field("phase") === "entry"
          ? f.field("action") === "could_not_close"
            ? `${f.name} could not be closed before the start`
            : `${f.name} was still open at the start`
          : f.field("place") === "minimised"
            ? `${f.name} was open but minimised`
            : f.field("place") === "other_desktop"
              ? `${f.name} was open on another desktop`
              : f.field("action") === "closed_by_app"
                ? `${f.name} was closed by the exam app`
                : `${f.name} was open behind the exam`,
    level: (f) => (hiddenTool(f) ? "look" : "note"),
    unknown: "whether it was used",
    honest: "Many programs start with the computer, or were left open from before.",
    todo: (f) =>
      hiddenTool(f)
        ? "Ask the candidate what it is for. Compare the photos and the submissions of this time."
        : "Nothing on its own.",
    check: "programs",
    paired: true,
    join: 60,
  },
  program_in_front: {
    title: (f) =>
      f.field("place") === "on_top"
        ? `${f.name} lay on top of the exam`
        : `${f.name} was in front of the exam`,
    level: (f) =>
    {
      const serious = hiddenTool(f) || heavy(f);
      if (f.seconds !== null && f.seconds < 3 && f.times < 3)
        return serious ? "look" : "note";
      return serious ? "first" : "look";
    },
    unknown: "what was open in it",
    honest: "A message, a call or an update can bring a program to the front.",
    todo: "Compare the photos and the submissions of this time.",
    check: "programs",
    paired: true,
    join: 60,
  },
  unknown_window: {
    title: (f) => `A window of ${f.name} lay over the exam`,
    level: (f) => (f.field("hidden_from_capture") === "yes" ? "look" : "note"),
    unknown: "what it showed",
    honest: "Drivers, volume controls and meeting tools do this.",
    todo: "Read the name. The same one on several computers is harmless.",
    check: "windows_above",
    paired: true,
    join: 60,
  },
  hidden_window: {
    title: (f) => `${f.name} had a window that hides from recordings`,
    level: "note",
    unknown: "what it showed",
    honest: "Password managers and messengers do this.",
    todo: "Nothing on its own.",
    check: "capture_mark",
    paired: true,
    join: 60,
  },
  false_name: {
    title: (f) => `${f.name} describes itself as another program`,
    level: "look",
    unknown: "who renamed it, or why",
    honest: "A portable copy or a home-made tool can look like this.",
    todo: "Ask the candidate about it.",
    check: "programs",
    paired: true,
    join: 60,
  },
  other_account: {
    title: "A second account was signed in on the computer",
    level: "note",
    unknown: "what was open there",
    honest: "Usual on a family computer.",
    todo: "Nothing on its own.",
    oneRow: true,
  },
  // Programs, from apps up to 6.0: the list of running programs only.
  listed_program: {
    title: (f) => `${f.name} was running during the exam`,
    level: "look",
    unknown: "whether it had a window, or was used",
    honest: "It can start by itself or keep running after it was closed.",
    todo: "Ask what it was for. Compare the photos and submissions of this time.",
    check: "programs",
    paired: true,
    join: 60,
  },
  // Leaving the exam.
  focus: {
    title: (f) =>
      f.name
        ? `${f.name} was in front of the exam`
        : "The exam window was not in front",
    level: (f) => (longOrOften(f, 3) ? "look" : "note"),
    unknown: "what was open in front of it",
    honest: "An update, a battery message or a system prompt can do this.",
    todo: "A long time says more than a short one. Compare the photos of this time.",
    check: "focus",
    // The page and the system both write it, and uploads are 5 s apart.
    join: 6,
    lasts: true,
  },
  locked: {
    title: "The computer was locked or switched to another user",
    level: "look",
    unknown: "who used it meanwhile",
    honest: "It locks itself after a while without input.",
    todo: "Compare the photos before and after.",
    check: "focus",
    join: 60,
    lasts: true,
  },
  system_prompt: {
    title: "A system message came to the front",
    level: "note",
    unknown: "",
    honest: "Permission and sign-in prompts come from the system.",
    todo: "Nothing.",
    join: 60,
    oneRow: true,
  },
  window_repaired: {
    title: "The app put its own window back in place",
    level: "note",
    unknown: "",
    honest: "Happens by itself on some computers.",
    todo: "Nothing.",
    oneRow: true,
  },
  other_desktop: {
    title: "Another desktop was shown",
    level: "note",
    unknown: "what was on it",
    honest: "A swipe on the trackpad does this by accident.",
    todo: "Look only if it happened often.",
    check: "focus",
    join: 60,
  },
  // Copy and paste.
  own_code: {
    title: "Copied or pasted their own code in the editor",
    level: "note",
    unknown: "",
    honest: "Ordinary work.",
    todo: "Nothing.",
    oneRow: true,
  },
  statement_copy: {
    title: "Copied text from the problem statement",
    level: "note",
    unknown: "",
    honest: "People copy sample input to test with it.",
    todo: "Nothing.",
    oneRow: true,
  },
  copied: {
    title: "Copied text",
    level: "note",
    unknown: "where it came from",
    honest: "Ordinary work.",
    todo: "Nothing.",
    oneRow: true,
  },
  pasted: {
    title: "Pasted text",
    level: "look",
    unknown: "where it came from: this app version did not say",
    honest: "It may be their own code.",
    todo: "Compare the submissions after it.",
    check: "clipboard",
    join: 60,
  },
  clipboard_changed: {
    title: "The clipboard changed",
    level: "note",
    unknown: "which program did it",
    honest: "Every copy counts, also of their own code.",
    todo: "Nothing.",
    oneRow: true,
  },
  paste_stopped: {
    title: "Tried to paste text from outside. It was stopped",
    level: (f) => (f.times >= 3 ? "look" : "note"),
    unknown: "what the text was",
    honest: "Old text still on the clipboard from before the exam.",
    todo: "Nothing was pasted. Look only if it happened often.",
    check: "clipboard",
    join: 5,
  },
  clipboard_other: {
    title: "Another program wrote to the clipboard",
    level: "look",
    unknown: "which program, and what it wrote",
    honest: "Clipboard managers and remote desktop tools do this by themselves.",
    todo: "Look at what was submitted after it.",
    check: "clipboard",
    join: 60,
  },
  clipboard_picture: {
    title: "A picture was put on the clipboard",
    level: "look",
    unknown: "what it showed",
    honest: "The Print Screen key is easy to hit by accident.",
    todo: "Compare with other entries of this time.",
    check: "clipboard",
    join: 60,
  },
  typed_by_program: {
    title: "Some keys were typed by a program",
    level: "note",
    unknown: "which program",
    honest: "On-screen keyboards, key remappers and gaming software do this.",
    todo: "Nothing on its own. Never ask about a disability.",
    join: 60,
    oneRow: true,
  },
  // Screens and remote viewing.
  second_screen: {
    title: "A second screen was connected",
    level: "look",
    unknown: "what it showed",
    honest: "A docking station, a projector or a loose cable.",
    todo: "Check whether staff allowed it.",
    check: "displays",
    paired: true,
    join: 15,
  },
  screen_change: {
    title: "The connected screens changed",
    level: "note",
    unknown: "what changed exactly",
    honest: "A loose cable, a dock, or a new resolution.",
    todo: "Nothing on its own.",
    check: "displays",
    join: 60,
  },
  mirrored: {
    title: "The screen was repeated on another one",
    level: "look",
    unknown: "who could see it",
    honest: "A projector or a television was connected.",
    todo: "Ask the candidate about it.",
    check: "mirrored",
    paired: true,
    join: 15,
  },
  remote_desktop: {
    title: "The exam was shown on another computer through a remote desktop",
    level: "first",
    unknown: "who was watching or typing",
    honest: "Some people work on their own computer this way.",
    todo: "Talk to the candidate.",
    check: "remote_session",
    paired: true,
    join: 60,
  },
  screen_shared: {
    title: "A program was recording or sharing the screen",
    level: "look",
    unknown: "who could see it",
    honest: "Some recording tools run all the time.",
    todo: "Ask what it was for.",
    check: "programs",
    join: 60,
    lasts: true,
  },
  // Camera.
  no_face: {
    title: "No face in the picture",
    level: (f) =>
      f.seconds !== null && f.seconds <= 60 && f.times < 3 ? "note" : "look",
    unknown: "where the candidate was",
    honest:
      "Low light, a covered camera, or looking down at scratch paper, which is allowed.",
    todo: "Open the picture and compare the photos around it.",
    check: "face",
    // Written once per time, after 15 s. Two uploads are up to 5 s apart.
    join: 6,
    lasts: true,
  },
  face_hidden: {
    title: "A person was there, but the face could not be seen",
    level: "note",
    unknown: "why the face could not be seen",
    honest: "Writing on paper or looking down. Both are allowed.",
    todo: "Nothing.",
    paired: true,
    join: 60,
  },
  more_faces: {
    title: "More than one face in the picture",
    level: "look",
    unknown: "whether that person helped",
    honest: "A poster, or somebody walking past.",
    todo: "Open the picture.",
    check: "face",
    // Written once per time, after 15 s. Two uploads are up to 5 s apart.
    join: 6,
    lasts: true,
  },
  phone: {
    title: "Something that looks like a phone",
    level: "look",
    unknown: "whether it is one",
    honest: "A calculator, a wallet or a remote control looks the same.",
    todo: "Open the picture first.",
    check: "phone",
    join: 30,
    // One look every 5 s.
    sampled: 15,
  },
  face_by_hand: {
    title: "The face check was replaced by a check by hand",
    level: "look",
    unknown: "whether somebody compared the photos",
    honest: "The automatic check does not work for everybody.",
    todo: "Compare the photo at check-in with a later one.",
    check: "face",
    oneRow: true,
  },
  microphone: {
    title: "The microphone was switched on or off",
    level: "note",
    unknown: "",
    honest: "The candidate may do this. A loose plug does it too.",
    todo: "Nothing.",
    oneRow: true,
  },
  camera_off: blind(
    "camera",
    "The camera was off",
    "the camera was off, so the face and phone checks could not look either",
    { paired: true, join: 60 },
  ),
  camera_missing: blind(
    "camera",
    "No camera picture",
    "no camera picture arrived, so the face and phone checks could not look either",
    { join: 120, sampled: 120, moment: true },
  ),
  face_check_off: blind("face", "The face check did not run", "it did not start"),
  phone_check_off: blind("phone", "The phone check did not run", "it did not start"),
  // The computer.
  slept: {
    title: "The computer was asleep",
    level: (f) => (f.seconds !== null && f.seconds > 120 ? "look" : "note"),
    unknown: "what happened during that time",
    honest: "The lid was closed or the battery was low.",
    todo: "Compare the photos before and after.",
    check: "sleep",
    paired: true,
    join: 60,
  },
  app_started: {
    title: (f) =>
      f.field("previous") === "unclean"
        ? "The exam app was started again after it had stopped"
        : "The exam app was started",
    level: (f) => (f.field("previous") === "unclean" ? "note" : "setup"),
    unknown: "why it stopped",
    honest: "A crash, an empty battery or a restart.",
    todo: "Compare the photos before and after.",
  },
  connection_gap: {
    title: "No connection to the server",
    level: "note",
    unknown: "",
    honest: "The network failed. The app kept its record and sent it later.",
    todo: "Nothing. Entries of that time arrived late.",
  },
  // Checks that did not work.
  keyboard_off: blind(
    "keyboard",
    "The block on shortcut keys was not working",
    "shortcut keys were not blocked",
    { paired: true, join: 60 },
  ),
  keyboard_unavailable: blind(
    "keyboard",
    "Shortcut keys cannot be blocked here",
    "this computer does not allow it",
  ),
  network_open: blind(
    "network_block",
    "Other programs may have had internet",
    "other programs may have had internet",
    { paired: true, join: 60 },
  ),
  display_watch_off: blind(
    "displays",
    "The watch for new screens did not run",
    "it did not start",
  ),
  sleep_watch_off: blind(
    "sleep",
    "The watch for sleep did not run",
    "it did not start",
  ),
  capture_check: blind(
    "capture_guard",
    "Screen capture may not be blocked",
    "it did not start",
  ),
  storage: blind(
    "event_storage",
    "The computer's storage was full",
    "the storage was full, so later entries may be missing",
  ),
  protection: blind(
    "protection",
    "The exam protection did not start or stop cleanly",
    "it did not start or stop cleanly. Tell support",
  ),
  delivery: blind(
    "delivery",
    "The app could not reach the server",
    "the server could not be reached for a moment",
    { moment: true },
  ),
  window_lock: blind(
    "protection",
    "The exam window could not be kept in front",
    "this computer does not let the app keep its window in front",
  ),
  // Setup notes: written once on every ordinary computer.
  setup_report: setup("The device check was delivered"),
  setup_capture: setup("Note about the screen capture block"),
  setup_registry: setup("Ordinary Windows account, so some system settings stay as they are"),
  setup_network: setup("Note about the network block"),
  setup_media: setup("State of camera and microphone at the start"),
  setup_browser: setup("Note about the app's own browser part"),
  setup_face: setup("Note about the face check before the start"),
  setup_waiver: {
    ...setup("Staff waived a check, or the candidate continued with a warning"),
    honest: "This was allowed.",
  },
  setup_restore: setup("The app gave the computer its settings back"),
} satisfies Record<string, Topic>;

export type TopicName = keyof typeof TOPICS;
export const topicOf = (name: TopicName): Topic => TOPICS[name];

type Role = "start" | "end";
type Kind = { topic: TopicName; role: Role };
const start = (topic: TopicName): Kind => ({ topic, role: "start" });
const end = (topic: TopicName): Kind => ({ topic, role: "end" });

export const KINDS: Readonly<Record<string, Kind>> = {
  program_open: start("program_open"),
  program_in_front: start("program_in_front"),
  unknown_window_over_exam: start("unknown_window"),
  window_hidden_from_capture: start("hidden_window"),
  program_with_false_name: start("false_name"),
  other_account_signed_in: start("other_account"),
  exam_app_started: start("app_started"),
  connection_gap: start("connection_gap"),

  blocked_app_started: start("listed_program"),
  blocked_app_resolved: end("listed_program"),
  screen_share_detected: start("screen_shared"),
  screen_recorder_running: start("screen_shared"),
  screen_capture_capable_app_running: start("screen_shared"),

  focus_loss: start("focus"),
  focus_lost: start("focus"),
  focus_loss_persistent: start("focus"),
  focus_episode_unresolved_at_session_end: start("focus"),
  focus_resumed: end("focus"),
  workstation_locked: start("locked"),
  session_switched: start("locked"),
  system_dialog_foreground: start("system_prompt"),
  space_changed: start("other_desktop"),
  fullscreen_reasserted: start("window_repaired"),
  always_on_top_reasserted: start("window_repaired"),

  clipboard_copy: start("copied"),
  clipboard_paste: start("pasted"),
  clipboard_paste_blocked: start("paste_stopped"),
  clipboard_write: start("clipboard_changed"),
  clipboard_external_write: start("clipboard_other"),
  clipboard_capture_image: start("clipboard_picture"),
  injected_input: start("typed_by_program"),

  extra_display: start("second_screen"),
  display_configuration_changed: start("screen_change"),
  remote_session_started: start("remote_desktop"),
  remote_session_ended: end("remote_desktop"),

  face_missing: start("no_face"),
  face_not_visible: start("face_hidden"),
  multiple_faces: start("more_faces"),
  object_suspected: start("phone"),
  face_verification_fallback: start("face_by_hand"),
  media_toggle: start("microphone"),
  media_initial_state: start("setup_media"),
  presence_skipped_camera_off: start("camera_off"),
  presence_unavailable: start("camera_missing"),
  presence_monitor_unavailable: start("face_check_off"),
  object_monitor_unavailable: start("phone_check_off"),

  system_sleep: start("slept"),
  system_woke: end("slept"),

  keyboard_hook_degraded: start("keyboard_off"),
  keyboard_lockdown_lost: start("keyboard_off"),
  keyboard_tap_passed: start("keyboard_off"),
  keyboard_hook_recovered: end("keyboard_off"),
  keyboard_lockdown_restored: end("keyboard_off"),
  keyboard_tap_restored: end("keyboard_off"),
  keyboard_tap_reenabled: end("keyboard_off"),
  keyboard_lockdown_advisory: start("keyboard_unavailable"),
  kiosk_presentation_degraded: start("window_lock"),
  network_lockdown_failed: start("network_open"),
  network_lockdown_degraded: start("network_open"),
  network_lockdown_restored: end("network_open"),
  network_lockdown_unconfirmed: start("setup_network"),
  network_lockdown_engaged: start("setup_network"),
  network_lockdown_not_applicable: start("setup_network"),
  display_monitoring_unavailable: start("display_watch_off"),
  display_monitoring_delayed: start("display_watch_off"),
  power_monitoring_unavailable: start("sleep_watch_off"),
  device_storage_full: start("storage"),
  lockdown_failed: start("protection"),
  lockdown_cleanup_failed: start("protection"),
  lockdown_restore_failed: start("protection"),
  lockdown_restore_pending: start("setup_restore"),
  lockdown_restore_completed: start("setup_restore"),
  api_unreachable: start("delivery"),
  readiness_report_delivery_failed: start("delivery"),

  readiness_report_delivered: start("setup_report"),
  capture_advisory: start("setup_capture"),
  registry_lockdown_advisory: start("setup_registry"),
  webview_policy_present: start("setup_browser"),
  desktop_setting_kept: start("setup_registry"),
  organizer_override_applied: start("setup_waiver"),
  onboarding_policy_warning: start("setup_waiver"),
  face_detection_fallback: start("setup_face"),
  face_capture_saved: start("setup_face"),
  face_capture_rejected: start("setup_face"),
};

/** Written about the app's own checks. They fill the "checks" part, never a list. */
export const ABOUT_CHECKS = new Set(["check_unavailable", "check_coverage", "presence_ok"]);

/** Help requests the app files by itself. Anything else came from a person. */
const APP_REPORTS = new Set([
  "blocked_app_started",
  "blocked_app_resolved",
  "media_toggle_on",
  "media_toggle_off",
  "system_sleep",
]);
export const isAppReport = (category: unknown) =>
  typeof category === "string" && APP_REPORTS.has(category);

/** What the scan of older apps calls a program, by its file name. */
const PROGRAMS: Record<string, string> = {
  "ms-teams": "Microsoft Teams",
  teams: "Microsoft Teams",
  microsoftteams: "Microsoft Teams",
  skype: "Skype",
  webex: "Webex",
  zoom: "Zoom",
  discord: "Discord",
  slack: "Slack",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  obs: "OBS Studio",
  obs32: "OBS Studio",
  obs64: "OBS Studio",
  gamebar: "Xbox Game Bar",
  teamviewer: "TeamViewer",
  teamvieweragent: "TeamViewer",
  teamviewerhost: "TeamViewer",
  teamviewer_service: "TeamViewer",
  anydesk: "AnyDesk",
  rustdesk: "RustDesk",
  parsec: "Parsec",
  parsecd: "Parsec",
  mstsc: "Remote Desktop Connection",
  "chrome-remote-desktop": "Chrome Remote Desktop",
  chrome: "Chrome",
  "google-chrome": "Chrome",
  msedge: "Edge",
  firefox: "Firefox",
  brave: "Brave",
  opera: "Opera",
  code: "Visual Studio Code",
  cursor: "Cursor",
  explorer: "Windows Explorer",
  wuauclt: "Windows Update",
};

/** `ms-teams.exe` to "Microsoft Teams"; an unknown name stays as it is. */
export function programName(file: string): string {
  const name = cleanName(file);
  const key = name.toLowerCase().replace(/\.exe$/, "");
  return Object.hasOwn(PROGRAMS, key) ? PROGRAMS[key] : name;
}

/**
 * The programs in one entry of an older app. It lists every process, so one
 * program can stand there six times.
 */
export const programNames = (detail: string): string[] =>
  [
    ...new Set(readDetail(detail).text.split(",").map(programName).filter(Boolean)),
  ].slice(0, 10);

/** What a help request that the app filed by itself says, in one sentence. */
export function appReportText(category: string, message: string): string {
  const programs = programNames(message).join(", ") || "A program from the list";
  if (category === "blocked_app_started") return `Program opened: ${programs}`;
  if (category === "blocked_app_resolved") return `Program closed: ${programs}`;
  return readDetail(message).text || category.replace(/_/g, " ");
}

/** Entry-gate checks by the names the app reports them under. */
const GATE_CHECKS: Record<string, string> = {
  contest_id: "the right contest",
  device_id: "the right device",
  camera: "camera",
  microphone: "microphone",
  network: "internet connection",
  network_lockdown: "network block",
  clock_integrity: "clock",
  keyboard_lockdown: "keyboard block",
  restricted_apps: "programs that must be closed",
  platform: "operating system",
  external_display: "second screen",
  remote_server: "remote desktop",
};
export function gateCheckLabel(check: unknown): string {
  const name = cleanName(check);
  return Object.hasOwn(GATE_CHECKS, name)
    ? GATE_CHECKS[name]
    : name.replace(/_/g, " ").trim() || "unnamed check";
}
