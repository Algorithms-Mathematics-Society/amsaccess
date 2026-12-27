// Real renders of Access with example data. Every capture is 2880 x 1800 (16:10),
// so any two screens can sit side by side without cropping or letterboxing.
export type ProductMediaKey =
  | "theme" | "home" | "prepare" | "hardware" | "workspace" | "submissions" | "reference" | "help" | "finish"
  | "teamLobby" | "teamWorkspace" | "teamBenchmarks" | "performance"
  | "organize" | "problems" | "monitor" | "standings" | "review" | "incidents";

export type ProductMedia = {
  src: string;
  /** The same screen in dark mode, aligned to the pixel. App screens only. */
  dark?: string;
  width: number;
  height: number;
  alt: string;
  title: string;
  caption: string;
  surface: string;
};

const APP = "Desktop app";
const CONSOLE = "Organizer console";

function screen(file: string, surface: string, title: string, caption: string, alt: string): ProductMedia {
  const dark = surface === APP ? `/product/v6/dark/${file}.png` : undefined;
  return { src: `/product/v6/${file}.png`, dark, width: 2880, height: 1800, surface, title, caption, alt };
}

export const productMedia: Record<ProductMediaKey, ProductMedia> = {
  // Drawn, not a capture: the exam window in both themes, aligned to the pixel.
  theme: { src: "/product/loops/theme-light.png", dark: "/product/loops/theme-dark.png", width: 2880, height: 1800, surface: APP, title: "Light and dark", caption: "The same exam window, in the theme each candidate picks.", alt: "The exam window: a problem and the candidate’s camera on the left, accepted C++ code on the right." },
  home: screen("home", APP, "Candidate home", "Assigned rounds and device readiness.", "Candidate home: a live contest with Enter Contest, a scheduled team round, a calendar, and a device readiness panel with six checks passed."),
  prepare: screen("device-check", APP, "Device setup", "Setup checks, each with its own result.", "Review your setup, step 11 of 12: ten checks including display, keyboard, camera, microphone and connection, all marked Ready."),
  hardware: screen("camera-check", APP, "Camera setup", "Camera setup, before the round begins.", "Check your presence, step 8 of 12: an illustrated candidate in the camera preview, with Presence confirmed below."),
  workspace: screen("workspace", APP, "The coding workspace", "Statement, editor and verdicts in one window.", "Coding workspace with the problem Calm Readings on the left, a complete C++ solution on the right, and an Accepted run with two cases passed."),
  submissions: screen("results", APP, "Verdicts and attempts", "Every attempt, with its verdict.", "A problem with time limits by language and three subtasks, beside two attempts: the first Wrong Answer, the second Accepted with 30 of 30 tests passed."),
  reference: screen("reference", APP, "Built-in reference", "The C++ reference, inside the exam window.", "The offline C++ reference open on std::deque inside the exam window, with a search box and Back to contest."),
  help: screen("announcement", APP, "Announcement", "An announcement, confirmed before work goes on.", "An announcement from the organizers clarifying a problem, with an I understand button, over the coding workspace."),
  finish: screen("finish", APP, "Review before finishing", "Every problem, checked before Finish.", "Review before finishing: five problems, three with an accepted attempt recorded and two with no submission, with Finish and exit."),
  teamLobby: screen("team-lobby", APP, "Team lobby", "Teammates choose their parts in the lobby.", "Team lobby: four parts, three of them taken, and four teammates with their part and whether they are ready."),
  teamWorkspace: screen("team-workspace", APP, "Team workspace", "Your part in the editor, with team voice in the same window.", "Team round workspace: the candidate’s own part, Log Parser, with its statement, C++ code and an Accepted run. The footer shows a teammate speaking."),
  teamBenchmarks: screen("team-benchmarks", APP, "Team benchmarks", "How long each part takes, when the round measures speed.", "Team benchmarks: a flamegraph coloured by part, a 61.2 ms median over 15 repetitions, each part’s share of the time, and a falling trend."),
  performance: screen("judge-panel", APP, "Judge panel", "Runtime, speed-up and flamegraph for one submission.", "Judge panel: 4.6 times faster than the starter, a flamegraph, a 40.1 ms median over 15 repetitions, and a trend over six submissions."),
  organize: screen("org-setup", CONSOLE, "Contest setup", "A round, with its schedule and problems.", "Contest page for Autumn Systems Round, scheduled, with its invite code and eight problems, each with time and memory limits and a score."),
  problems: screen("org-problem", CONSOLE, "Problem preview", "A problem, as candidates will read it.", "Preview of the problem Page Cache Eviction: limits, 48 tests, two subtasks worth 30 and 70 points, the statement and two sample cases."),
  monitor: screen("org-monitor", CONSOLE, "Live monitor", "The state of a live round, at a glance.", "Live overview of a running round: time left, nine candidates in the room, requests waiting, how many solved each problem, and a timeline of staff events."),
  standings: screen("org-results", CONSOLE, "Standings", "Standings, with scores and penalties.", "Final leaderboard with rank, problems solved, score, penalty and a result for each problem, with an Export standings button."),
  review: screen("org-submissions", CONSOLE, "Submission review", "Every submission, ready to open or export.", "Submissions list with time, candidate, problem, verdict, tests passed, run time and memory, and buttons for Rejudge, Standings CSV and Submissions CSV."),
  incidents: screen("org-incidents", CONSOLE, "Invigilation", "Requests and problems, waiting for a person.", "Issues waiting on staff: a re-entry request with Let them back in and Refuse, two help requests, and one candidate held at entry by a failed camera check."),
};
