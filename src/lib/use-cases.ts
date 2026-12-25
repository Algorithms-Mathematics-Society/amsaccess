// Public pages for the people who run rounds. Every claim here must be true of
// the published app; see the limits in /docs/what-access-checks-and-records.
import type { ProductMediaKey } from "../app/(marketing)/product/product-media";
import { ASCENT_PROOF } from "./proof.ts";

type Item = { title: string; body: string };
export type UseCase = {
  slug: string;
  name: string;
  metaTitle: string;
  metaDescription: string;
  title: string;
  answer: string;
  media: ProductMediaKey;
  fitTitle: string;
  fit: Item[];
  stepsTitle: string;
  steps: Item[];
  stepsMedia: ProductMediaKey;
  limitsTitle: string;
  limits: Item[];
  questions: Item[];
  guide: { href: string; label: string };
  /** The main button: its words, and the choice it makes on the contact form. */
  action: { label: string; href: string };
  proof?: string;
};

export const useCases: UseCase[] = [
  {
    slug: "coding-contests",
    action: { label: "Plan a contest", href: "/contact?for=contest" },
    proof: ASCENT_PROOF,
    name: "Coding contests",
    metaTitle: "Run a secure coding contest · Access by AMS",
    metaDescription:
      "Run solo or team coding contests with ICPC or IOI scoring, Polygon packages, a live staff leaderboard and a secure desktop app for contestants.",
    title: "Run a secure coding contest",
    answer:
      "Access by AMS runs programming contests from setup to final standings. Organizers import Polygon packages and manage the round in a web console. Contestants read, code and submit in a desktop app that checks their device first and limits switching to other apps.",
    media: "workspace",
    fitTitle: "What a contest gets",
    fit: [
      { title: "ICPC or IOI scoring", body: "Use ICPC penalties, IOI subtasks or weighted partial credit. Staff follow a live leaderboard." },
      { title: "Your Polygon problems", body: "Upload a full Linux package. Custom checkers, interactive problems and subtasks are supported, and the judge tests your tagged solutions before the contest." },
      { title: "Solo or team", body: "Run individual rounds, or teams of up to five with a lobby, built-in voice and one combined submission." },
      { title: "Seven language choices", body: "Offer C++17, C++20, C++23, C17, Python, PyPy and Java 21, or only some of them. Python, PyPy and Java get longer time limits." },
    ],
    stepsTitle: "How to run a contest in Access",
    steps: [
      { title: "Build the round", body: "Create a draft with the schedule, scoring, languages and problems." },
      { title: "Add contestants", body: "Import them from a CSV, then issue and email their sign-in details." },
      { title: "Hold a practice round", body: "Contestants install the app, check their device and try the real judge without a score." },
      { title: "Run and export", body: "Watch the live monitor, answer help requests, then export standings and submissions as CSV." },
    ],
    stepsMedia: "standings",
    limitsTitle: "Good to know before you choose",
    limits: [
      { title: "Contestants install an app", body: "Rounds run in a desktop app for Windows, macOS and Linux. There is no phone, tablet or browser version of the contest itself." },
      { title: "No plagiarism detection", body: "Staff can open each submission and export the records, but Access does not compare code for similarity." },
      { title: "Team rounds use C++", body: "Team and performance rounds are C++ only. Solo rounds can use every language listed above." },
    ],
    questions: [
      { title: "Can I import problems from Codeforces Polygon?", body: "Yes. Upload the full Linux package from Polygon. Access reads the statement, tests, checker, subtasks and tagged solutions, and the judge checks them after upload. A version that fails cannot be added to a contest." },
      { title: "What happens if the internet drops during a contest?", body: "Contestants keep writing and their code saves on the computer. Run and Submit need a connection. If a Submit is interrupted, the app retries it with the same reference to avoid counting it twice." },
      { title: "Can the leaderboard be frozen?", body: "Yes. The web scoreboard can be frozen while staff keep the live view. In solo rounds, the desktop app shows contestants only their own results." },
    ],
    guide: { href: "/docs/prepare-questions", label: "Prepare and verify questions" },
  },
  {
    slug: "technical-hiring",
    action: { label: "Plan a hiring round", href: "/contact?for=hiring" },
    name: "Technical hiring",
    metaTitle: "Secure coding tests for technical hiring · Access by AMS",
    metaDescription:
      "Give every candidate the same coding problems and time in a secure desktop app. Review source code, verdicts and session events before the interview.",
    title: "Coding tests for technical hiring",
    answer:
      "Access by AMS is a coding assessment tool for hiring teams. Every candidate solves the same problems under the same clock in a secure desktop app. Your team then reads the source code, the verdicts and the session events, and makes the decision.",
    media: "review",
    fitTitle: "What your team can review",
    fit: [
      { title: "The source code", body: "Open the code behind any submission, with its verdict, tests passed, run time and memory." },
      { title: "How the work developed", body: "See every attempt in order, so a correct final answer is not the only thing you know about a candidate." },
      { title: "Performance work", body: "In a performance round, correct C++ solutions are measured over repeated runs for speed. The Access team sets these rounds up with you." },
      { title: "Session events", body: "Timed events and still photos show moments that may need a closer look. A person reviews them. An event proves nothing on its own." },
    ],
    stepsTitle: "How a hiring round works",
    steps: [
      { title: "Choose the problems", body: "Bring your own problem packages and decide the languages, time and scoring." },
      { title: "Invite candidates", body: "Import the list, then email each person their sign-in details and setup instructions." },
      { title: "Let them prepare", body: "Candidates see what is checked, test their device and can try a practice round you set up." },
      { title: "Review and decide", body: "Read the submissions, export the results and apply your own hiring criteria." },
    ],
    stepsMedia: "submissions",
    limitsTitle: "What Access leaves to you",
    limits: [
      { title: "The hiring decision", body: "Access does not rank people for a job or reject anyone automatically. It gives your team evidence to read." },
      { title: "Identity checks", body: "Photos are there for a person to review. Access does not match faces or verify identity." },
      { title: "Your notice to candidates", body: "Tell candidates why you collect this information and how long you will keep it. Agree on those details with us before the round." },
    ],
    questions: [
      { title: "Does Access record candidates on video?", body: "No. There is no continuous video, audio or screen recording. The app sends still photos at entry and exit, about every two minutes, and with camera alerts." },
      { title: "Which languages can candidates use?", body: "You choose from C++17, C++20, C++23, C17, Python, PyPy and Java 21. Performance rounds use C++." },
      { title: "Can software stop all cheating in a coding test?", body: "No. Access makes common shortcuts harder and keeps a record for your staff. For a high-stakes round, we also recommend invigilators in the room." },
    ],
    guide: { href: "/docs/review-results", label: "Review results and session activity" },
  },
  {
    slug: "programming-exams",
    action: { label: "Plan an exam", href: "/contact?for=exam" },
    name: "Programming exams",
    metaTitle: "Secure programming exams for universities · Access by AMS",
    metaDescription:
      "Hold programming exams and lab tests in a full-screen desktop app. Automatic judging, partial credit, invigilation tools and CSV exports for grading.",
    title: "Programming exams for universities",
    answer:
      "Access by AMS runs programming exams and lab tests on Windows, macOS and Linux computers. Students write and run real code in a full-screen exam app, an automatic judge scores it against your tests, and staff watch the round and export the results.",
    media: "hardware",
    fitTitle: "What an exam gets",
    fit: [
      { title: "A controlled exam window", body: "The exam runs full screen. Common app-switching shortcuts are blocked on supported systems, and leaving the window is recorded with a time." },
      { title: "Partial credit", body: "Use IOI scoring with subtasks, so a student with a partly working solution can still earn points." },
      { title: "Allowed references", body: "Students get an offline C++ reference inside the exam, and you can add your own reference sheet." },
      { title: "Tools for invigilators", body: "Staff see help requests and incidents as they happen, approve a student’s return and post announcements to everyone." },
    ],
    stepsTitle: "How to run a programming exam",
    steps: [
      { title: "Prepare the questions", body: "Upload problem packages with tests, then preview each one as students will read it." },
      { title: "Add the class", body: "Import students from a CSV and issue their sign-in details. Students cannot register themselves." },
      { title: "Practise first", body: "Hold an unscored round on the same computers. Fix installation and camera permissions before exam day." },
      { title: "Invigilate and grade", body: "Run the exam, review anything that needs a person, then export standings and submission records as CSV." },
    ],
    stepsMedia: "incidents",
    limitsTitle: "Plan for these early",
    limits: [
      { title: "Protection differs by system", body: "Windows, macOS and Linux allow different controls. Choose one kind of lab computer where you can, and test it." },
      { title: "Windows shows a warning", body: "The Windows installer is not code-signed. Check its SHA-256 before installing, and ask IT to prepare managed computers." },
      { title: "Keep invigilators", body: "Access supports the people in the room. It does not replace them in an exam that matters." },
    ],
    questions: [
      { title: "Can students use their own laptops?", body: "Yes, if the laptop runs a supported Windows, macOS or Linux setup and passes the checks. Ask students to install the app and try a practice round well before the exam." },
      { title: "Do students need the internet?", body: "Yes, to sign in, run code and submit. If the connection drops, they can keep writing and their code saves on the computer until it returns." },
      { title: "Can I export results for grading?", body: "Yes. Download standings with each problem’s result, submission records and the roster as CSV. The standings file has no total points column, and source code is read in the console." },
    ],
    guide: { href: "/docs/organize-assessment", label: "Prepare an assessment round" },
  },
  {
    slug: "proctored-coding-tests",
    action: { label: "Plan an online assessment", href: "/contact" },
    name: "AI proctoring",
    metaTitle: "Proctored coding tests with AI checks · Access by AMS",
    metaDescription:
      "Run proctored coding tests with AI face and phone detection, still photos and a live view for staff. AI flags the moment and your team makes the decision.",
    title: "Proctored coding tests, with AI checks built in",
    answer:
      "Access runs AI models on the candidate’s computer during the test. They notice when no face is in view, when there is more than one, and when a phone appears. Each alert reaches your staff with its time and, where available, a photo. Your team decides what it means.",
    media: "hardware",
    fitTitle: "What is watched during the test",
    fit: [
      { title: "Faces", body: "AI checks whether someone is in front of the camera, and whether a second person has joined them." },
      { title: "Phones", body: "AI looks for a phone in the camera view and sends an alert when it finds one." },
      { title: "The exam window", body: "Leaving the window, leaving full screen and pasting from outside the editor are recorded with a time." },
      { title: "The computer", body: "Before entry, Access looks for screen recorders, remote desktop tools and debuggers, and asks the candidate to close them." },
    ],
    stepsTitle: "How proctoring works in Access",
    steps: [
      { title: "Check", body: "The candidate sees what is checked, then tests the camera, display and connection before entry." },
      { title: "Notice", body: "AI and the exam window pick up moments that may need a person’s attention." },
      { title: "Review", body: "Staff see alert counts and help requests during the round, then open a candidate to see each alert, its time and the photos." },
      { title: "Decide", body: "Your team reads the event alongside the code and the attempts, then acts by your own rules." },
    ],
    stepsMedia: "incidents",
    limitsTitle: "What stays with people",
    limits: [
      { title: "The judgement", body: "An alert is a reason to look. Access never fails or accuses a candidate on its own." },
      { title: "Identity", body: "The AI detects that a face is present. It does not recognize whose face it is." },
      { title: "Privacy", body: "The detection runs on the candidate’s computer. Still photos go to your staff. There is no continuous video, audio or screen recording." },
    ],
    questions: [
      { title: "What does the AI check in a coding test?", body: "It checks the camera view for three things: no face, more than one face, and a phone. The models run on the candidate’s computer." },
      { title: "Does the AI decide who cheated?", body: "No. It flags a moment for a person to review. Your staff look at the photo, the time and the work, and make the decision." },
      { title: "When are photos taken?", body: "At entry and exit, about every two minutes, and with camera alerts. Your staff can see them during and after the round." },
    ],
    guide: { href: "/docs/what-access-checks-and-records", label: "Read the full list of checks and records" },
  },
  {
    slug: "lockdown-browser",
    action: { label: "Plan an online assessment", href: "/contact" },
    name: "Lockdown browser alternative",
    metaTitle: "Lockdown browser for programming exams · Access by AMS",
    metaDescription:
      "Looking for a lockdown browser for programming exams? Access is a secure exam app with a code editor, compiler and judge for Windows, macOS and Linux.",
    title: "A lockdown browser, built for programming exams",
    answer:
      "A lockdown browser locks the screen around a web page. Access is a secure exam app made for code: the full-screen window, editor, compilers, automatic judge and proctoring come together. Students write, run and submit programs without opening another tool.",
    media: "workspace",
    fitTitle: "What the exam app includes",
    fit: [
      { title: "A full-screen exam", body: "Common shortcuts for switching apps and taking screenshots are blocked on supported systems. Leaving the window is recorded." },
      { title: "A real coding workspace", body: "Students run C++, C, Python, PyPy or Java on the samples and their own cases before they submit." },
      { title: "An automatic judge", body: "Each submission is tested and gets a named verdict, with partial credit if you use it." },
      { title: "AI proctoring", body: "Face and phone checks run on the computer, and alerts go to your staff for review." },
    ],
    stepsTitle: "From install to results",
    steps: [
      { title: "Install", body: "Students download the app for Windows, macOS or Linux and sign in with details you issue." },
      { title: "Check", body: "Guided setup tests the display, keyboard, camera and connection, and explains how to fix a problem." },
      { title: "Work", body: "The statement, editor, results and an offline C++ reference are in one window." },
      { title: "Review", body: "Staff read the code, verdicts and alerts in a web console, then export the results." },
    ],
    stepsMedia: "prepare",
    limitsTitle: "Is it the right choice?",
    limits: [
      { title: "Choose Access for code", body: "It fits exams where students write programs and you want them tested automatically." },
      { title: "Choose another tool for quizzes", body: "If the exam is a quiz inside your learning management system, a lockdown browser made for that system fits better." },
      { title: "Test your own computers", body: "Windows, macOS and Linux allow different controls. Run a practice round on the machines you will use, and keep invigilators in the room." },
    ],
    questions: [
      { title: "How is Access different from a lockdown browser?", body: "A lockdown browser restricts the computer while a web page runs the exam. Access also provides the exam: the problems, editor, compilers, judge, proctoring and review." },
      { title: "Does it work on Linux?", body: "Yes. There are DEB, RPM and AppImage packages for 64-bit Intel and AMD computers. Controls vary by desktop environment, so test your setup first." },
      { title: "Can students paste code from outside?", body: "No. Pasting from outside the editor is blocked and recorded. The pasted text itself is not stored." },
    ],
    guide: { href: "/docs/system-requirements", label: "Check the system requirements" },
  },
];

export const getUseCase = (slug: string) => useCases.find((item) => item.slug === slug);
