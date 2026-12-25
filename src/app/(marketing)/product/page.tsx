import type { Metadata } from "next";
import Link from "next/link";
import { MarketingHeader } from "@/components/MarketingHeader";
import { MarketingFooter } from "@/components/MarketingFooter";
import { PlatformLogo } from "@/components/PlatformLogo";
import { ProductShot } from "@/components/ProductShot";
import { ReleaseRequirements } from "@/components/ReleaseRequirements";
import { ACCESS_DOWNLOAD_URL, ORGANIZER_SIGN_IN_URL } from "@/lib/product-links";
import { application, breadcrumbs, StructuredData } from "@/lib/structured-data";
import type { ProductMediaKey } from "./product-media";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "How Access works: a coding round from setup to results",
  description:
    "See how Access runs a coding round: contest setup, device checks, the coding workspace, team and performance rounds, live monitoring and code review.",
};

type Stage = {
  id: string;
  nav: string;
  title: string;
  intro: string;
  media?: ProductMediaKey;
  more?: [ProductMediaKey, ProductMediaKey];
  details: { title: string; body: string }[];
  link?: { href: string; label: string };
};

const stages: Stage[] = [
  {
    id: "organize",
    nav: "Set up",
    title: "Set up the round",
    intro:
      "Build the round as a draft in the organizer console. Problems, people and rules sit together, so your team can check each one before anything is published.",
    more: ["organize", "problems"],
    details: [
      {
        title: "Schedule and scoring",
        body: "Set the start, the end and the leaderboard freeze. Choose ICPC penalties, IOI subtasks or weighted partial credit, and the languages candidates may use.",
      },
      {
        title: "Problem packages",
        body: "Upload a Polygon package, including interactive problems and subtasks. The judge runs its checker, tests and tagged solutions before you rely on it.",
      },
      {
        title: "People and sign-ins",
        body: "Import a CSV with a preview, then issue, email, revoke or reissue each candidate’s sign-in details.",
      },
      {
        title: "Roles for your team",
        body: "Owners, problem setters, contest managers and others each get their own role. Interns cannot see participant data.",
      },
    ],
    link: { href: "/docs/organize-assessment", label: "Read the organizer guide" },
  },
  {
    id: "prepare",
    nav: "Prepare",
    title: "Prepare the device",
    intro:
      "Candidates install the app, sign in and go through guided setup. A missing camera or a running screen recorder shows up here, while there is still time to fix it.",
    media: "prepare",
    more: ["home", "hardware"],
    details: [
      {
        title: "Every step has a result",
        body: "Full screen, displays, keyboard, applications, camera, microphone and connection. Candidates see what passed and what needs attention.",
      },
      {
        title: "Rules you set",
        body: "Choose whether an extra display blocks entry, warns or is only recorded. Staff can allow a time-limited exception for one candidate.",
      },
      {
        title: "Practice first",
        body: "A practice round uses real problems and the real judge, unscored. Candidates meet the setup once before it matters.",
      },
      {
        title: "Help during setup",
        body: "The help chat works even before sign-in, so a stuck candidate can reach staff from the same screen.",
      },
    ],
    link: { href: "/docs/candidate-setup", label: "Read the candidate setup guide" },
  },
  {
    id: "workspace",
    nav: "Workspace",
    title: "Work in one window",
    intro:
      "Statement, editor, tests and verdicts share one screen. Candidates can tell a saved draft, a test run and a scored submission apart.",
    media: "workspace",
    more: ["submissions", "reference"],
    details: [
      {
        title: "Run before you submit",
        body: "Run on the samples and up to 20 custom cases. A run never scores. Submit sends the code to the judge and returns a named verdict.",
      },
      {
        title: "When code is saved",
        body: "Every edit saves on the computer, even offline. A background copy on the server lets work move to a spare machine. Earlier copies can be restored.",
      },
      {
        title: "Languages",
        body: "C++17, C++20, C++23, C17, Python 3.12, PyPy 3.9 and Java 21. Each round chooses which ones to allow.",
      },
      {
        title: "References included",
        body: "An offline C++ reference, the organizer’s own reference sheet, and an assistant that answers from documentation.",
      },
    ],
    link: { href: "/docs/taking-an-assessment", label: "How Run, Submit and saving work" },
  },
  {
    id: "teams",
    nav: "Teams",
    title: "Run a team round",
    intro:
      "Teams of up to five split one problem into parts, build them side by side and submit a single result. Everyone can see who owns what. Team rounds use C++.",
    media: "teamWorkspace",
    more: ["teamLobby", "teamBenchmarks"],
    details: [
      {
        title: "Lobby and parts",
        body: "Teammates discuss the problem, then choose their parts. Staff can assign parts instead. Parts lock once everyone is ready, or when choosing time runs out.",
      },
      {
        title: "Voice inside the app",
        body: "The team talks in the same window it works in. Nobody needs a second device or a separate call.",
      },
      {
        title: "Approve, then submit",
        body: "Members approve the parts. The team submits when everyone present has approved, or at the deadline.",
      },
      {
        title: "Tested together",
        body: "After submission, an integration suite runs on the combined program, so a part that passes alone must also work with the rest.",
      },
    ],
  },
  {
    id: "performance",
    nav: "Performance",
    title: "Measure performance",
    intro:
      "For rounds where speed matters, correctness comes first. The judge measures only submissions that pass every test, then shows the candidate where the time goes. These rounds use C++, and the Access team sets them up with you.",
    media: "performance",
    details: [
      {
        title: "Repeated runs",
        body: "Each result is a median over repeated runs, shown with its spread, so one noisy run does not decide it.",
      },
      {
        title: "Speed-up",
        body: "Candidates see how their code compares with the starter they were given.",
      },
      {
        title: "Flamegraph",
        body: "A flamegraph shows which functions take the time, so the next change is an informed one.",
      },
      {
        title: "Trend",
        body: "The last 30 submissions are plotted, so candidates can see whether a change helped.",
      },
    ],
  },
  {
    id: "live",
    nav: "Live",
    title: "Watch the round live",
    intro:
      "Your staff see what needs attention as it happens and can deal with one candidate without interrupting the rest.",
    more: ["monitor", "incidents"],
    details: [
      {
        title: "Incidents and photos",
        body: "Events arrive with their time and any photo. Staff review and resolve them. An event alone is not proof of misconduct.",
      },
      {
        title: "Returning candidates",
        body: "If someone has to leave and come back, the request reaches staff, who approve or reject it.",
      },
      {
        title: "Help chat",
        body: "Candidates write to staff from inside the exam and read the answer in the same window.",
      },
      {
        title: "Announcements",
        body: "Post a message to everyone. Candidates acknowledge it, and staff can see who has.",
      },
    ],
    link: { href: "/docs/what-access-checks-and-records", label: "What Access checks and records" },
  },
  {
    id: "review",
    nav: "Review",
    title: "Review the results",
    intro:
      "After the round, every submission can be opened, rejudged or exported. Access keeps the record, and your reviewers make the judgement.",
    more: ["review", "standings"],
    details: [
      {
        title: "Source and verdicts",
        body: "Open the code behind any submission, with its verdict, passed tests, runtime and memory.",
      },
      {
        title: "Standings",
        body: "Scores follow the rules you set. Freeze the board for candidates while staff keep the live view.",
      },
      {
        title: "Rejudge",
        body: "Judge every submission in a round again, or only the ones that ended in a system error.",
      },
      {
        title: "Exports",
        body: "Download standings, submissions and the roster as CSV for your own records or grading.",
      },
    ],
    link: { href: "/docs/review-results", label: "Read the review guide" },
  },
];

const WIDE = "(max-width: 1208px) calc(100vw - 48px), 1160px";
const HALF = "(max-width: 700px) calc(100vw - 48px), (max-width: 1208px) 46vw, 564px";

export default function ProductPage() {
  return (
    <div className={styles.product} data-access-theme>
      <StructuredData graph={[application(), breadcrumbs([["Product", "/product"]])]} />
      <MarketingHeader />
      <main id="product-main">
        <section className={styles.hero} aria-labelledby="product-title">
          <h1 id="product-title">How a round runs in Access</h1>
          <p>
            Follow one round from setup to results. Your staff work in a web
            console. Candidates work in a desktop app that checks their device
            before they enter.
          </p>
          <div className={styles.heroActions}>
            <Link className={styles.heroButton} href="/contact" data-count="plan">
              Plan a round
            </Link>
          </div>
          <p className={styles.exampleNote}>
            Screens show Access with example data. Select any screen to enlarge
            it.
          </p>
        </section>

        <nav className={styles.stageNav} aria-label="Stages of a round">
          <ol>
            {stages.map((stage) => (
              <li key={stage.id}>
                <a href={`#${stage.id}`}>{stage.nav}</a>
              </li>
            ))}
            <li>
              <a href="#requirements">Requirements</a>
            </li>
          </ol>
        </nav>

        {stages.map((stage) => {
          const details = (
            <dl className={styles.details}>
              {stage.details.map((detail) => (
                <div key={detail.title}>
                  <dt>{detail.title}</dt>
                  <dd>{detail.body}</dd>
                </div>
              ))}
            </dl>
          );
          return (
          <section
            key={stage.id}
            id={stage.id}
            className={styles.stage}
            aria-labelledby={`${stage.id}-title`}
          >
            <div className={styles.container}>
              <div className={styles.heading}>
                <h2 id={`${stage.id}-title`}>{stage.title}</h2>
                <p>{stage.intro}</p>
              </div>
              {stage.media && <ProductShot name={stage.media} sizes={WIDE} />}
              {stage.media && details}
              {stage.more && (
                <div className={styles.pair}>
                  {stage.more.map((name) => (
                    <ProductShot key={name} name={name} sizes={HALF} />
                  ))}
                </div>
              )}
              {!stage.media && details}
              {stage.link && (
                <p className={styles.more}>
                  <Link href={stage.link.href}>{stage.link.label}</Link>
                  {stage.id === "review" && (
                    <Link href="/contact" data-count="plan">Plan a round</Link>
                  )}
                </p>
              )}
            </div>
          </section>
          );
        })}

        <section
          id="requirements"
          className={styles.stage}
          aria-labelledby="requirements-title"
        >
          <div className={styles.container}>
            <div className={styles.heading}>
              <h2 id="requirements-title">What candidates need</h2>
              <p>
                A Windows, macOS or Linux computer, a webcam, a microphone and
                an internet connection. Share this early, so installation and
                permissions are settled before the day.
              </p>
            </div>
            <ul className={styles.platforms} aria-label="Desktop platforms">
              {(["Windows", "macOS", "Linux"] as const).map((platform) => (
                <li key={platform}>
                  <PlatformLogo platform={platform} width={28} height={28} />
                  {platform}
                </li>
              ))}
            </ul>
            <ReleaseRequirements />
            <p className={styles.more}>
              <a href={ACCESS_DOWNLOAD_URL}>Download Access</a>
            </p>
          </div>
        </section>

        <section className={styles.closing} aria-labelledby="product-contact-title">
          <div className={styles.container}>
            <h2 id="product-contact-title">Tell us about your round</h2>
            <p>
              Send the date, the format and roughly how many candidates. Ask
              about a problem format, a device or a review requirement.
            </p>
            <div className={styles.actions}>
              <Link className={styles.button} href="/contact" data-count="plan">
                Plan a round
              </Link>
              <a href={ORGANIZER_SIGN_IN_URL}>Organizer sign in</a>
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
