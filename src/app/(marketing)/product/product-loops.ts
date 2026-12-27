// Drawn scenes that explain one thing each. They are not screenshots: the real
// screens are in the guides. Every loop is 1920 x 1200 at 60 frames a second,
// and starts on the picture in /product/loops/<file>.png (2880 x 1800).
export type ProductLoopKey =
  | "solo" | "team" | "performance" | "setup" | "reference" | "help" | "finish" | "camera"
  | "build" | "problems" | "live" | "review" | "standings" | "incidents"
  | "workspace" | "parts" | "home" | "lock" | "alerts";

export type ProductLoop = { alt: string; caption: string; /** A picture only, with no film. */ still?: boolean };

export const productLoops: Record<ProductLoopKey, ProductLoop> = {
  solo: { caption: "Try again until it is accepted.", alt: "One candidate, five problems and a running clock. The third problem gets a wrong answer, is sent again and is accepted." },
  team: { caption: "Five parts, one submission.", alt: "Five teammates each take a part, talk, approve the work, and the parts join into one result." },
  performance: { caption: "Tests first, then time.", alt: "All tests pass. Then two time bars: the starter code takes 184 milliseconds, the candidate’s code 40, which is 4.6 times faster." },
  setup: { caption: "A problem is found while there is time to fix it.", alt: "Display, keyboard, camera, microphone and connection are checked in turn. The microphone needs attention, is turned on, and the candidate is ready." },
  reference: { caption: "The C++ reference, inside the exam window.", alt: "The page for std::deque open inside the exam, with the clock still showing and a button back to the contest.", still: true },
  help: { caption: "Ask, and everyone gets the answer.", alt: "A candidate asks whether n can be zero. Staff answer, and the answer becomes an announcement that each candidate confirms." },
  finish: { caption: "What has been sent, before you finish.", alt: "Five problems: three submitted, two with no submission, above a Finish and exit button.", still: true },
  camera: { caption: "AI points it out. A person decides.", alt: "A dark object in a candidate’s hand is marked as looking like a phone. A member of staff opens the next photo: it is a calculator." },
  build: { caption: "When, what and who, in one place.", alt: "An empty round fills up: its time, five problems, then the candidates from a CSV file. Its status changes from Draft to Scheduled." },
  problems: { caption: "Checked before anyone sees it.", alt: "A Polygon package opens. Its checker, tests and solutions are checked one by one, and the package is verified." },
  live: { caption: "Who is in, and who needs help.", alt: "A live round with 249 people in the room and progress on five problems. One candidate needs help, and staff resolve it." },
  review: { caption: "Open the code behind any verdict.", alt: "Three submissions with their verdicts. One opens to show its code, then the list is exported as a CSV file." },
  standings: { caption: "The live board, as your staff see it.", alt: "Three candidates on a leaderboard. The third solves one more problem and moves up to second." },
  incidents: { caption: "A person lets them back in.", alt: "One candidate drops out of a room after a laptop restart. Staff press Let them back in, and the candidate returns." },
  workspace: { caption: "Read, write, run and submit in one window.", alt: "A problem on the left and C++ code on the right. The samples pass after Run, all tests pass after Submit, and the code is accepted." },
  parts: { caption: "Written apart, tested together.", alt: "Four teammates write four parts at the same time and approve them. The parts join and are tested as one program." },
  home: { caption: "The round opens when its time comes.", alt: "A scheduled round counts down, goes live, and the Enter Contest button becomes active." },
  lock: { caption: "The exam takes the whole screen.", alt: "Start exam grows to fill the screen. Messages, search, an AI assistant and screen sharing stop at its edge." },
  alerts: { caption: "Every alert has a time, and a person to look at it.", alt: "One candidate’s alerts with their times: no face, something that looks like a phone, left the window. A member of staff opens the photo." },
};
