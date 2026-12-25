import type { Metadata } from "next";
import { getImageProps } from "next/image";
import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { MarketingHeader } from "@/components/MarketingHeader";
import { MarketingFooter } from "@/components/MarketingFooter";
import { LiveWorkspace } from "@/components/live/LiveWorkspace";
import { ProductShot } from "@/components/ProductShot";
import { ScreenTabs, type ScreenTab } from "@/components/ScreenTabs";
import { MONITORING_GUIDE_PATH } from "@/lib/assessment-information";
import { ACCESS_DOWNLOAD_URL, ORGANIZER_SIGN_IN_URL } from "@/lib/product-links";
import { ASCENT_PROOF } from "@/lib/proof";
import { application, questions, StructuredData, website } from "@/lib/structured-data";
import { productMedia, type ProductMediaKey } from "./product/product-media";
import styles from "./page.module.css";

export const metadata: Metadata = {
  // Already carries the brand, so the root layout must not add it again.
  title: { absolute: "Access by AMS: secure coding contests, tests and exams" },
  description:
    "Run coding contests, hiring tests and programming exams in one secure app, with a code judge and AI proctoring built in. Review every submission.",
};

const formats: {
  id: string;
  name: string;
  headline: string;
  body: string;
  points: string[];
  media: ProductMediaKey;
}[] = [
  {
    id: "solo",
    name: "Solo round",
    headline: "One candidate, a set of problems, a clock.",
    body: "Candidates read the statement, write code and test it on the samples and their own cases before they submit. The judge returns a named verdict for every attempt.",
    points: [
      "C++, C, Python, PyPy and Java, chosen per round",
      "ICPC penalties, IOI subtasks or weighted partial credit",
      "Interactive problems and custom checkers",
    ],
    media: "submissions",
  },
  {
    id: "team",
    name: "Team round",
    headline: "Up to five people, one shared result.",
    body: "Teammates meet in a lobby, talk over built-in voice and choose who takes which part. Everyone can see where each part stands. When the team approves, the parts are submitted together and tested as one program.",
    points: [
      "Voice inside the app, with no separate call",
      "One owner for every part, with its status and verdict",
      "Submission by team approval, or at the deadline",
    ],
    media: "teamLobby",
  },
  {
    id: "performance",
    name: "Performance round",
    headline: "Correct first. Then measured for speed.",
    body: "Once a submission passes every test, the judge measures it over repeated runs. Candidates see how much faster they are than the starter code, and a flamegraph shows where the time still goes. The Access team sets these rounds up with you.",
    points: [
      "Median runtime, spread and instruction count",
      "Speed-up against the starter code",
      "A trend across the last 30 submissions",
    ],
    media: "performance",
  },
];

const candidateItems: { title: string; body: string; media: ProductMediaKey }[] = [
  {
    title: "Ready before the round",
    body: "Setup checks the display, keyboard, camera, microphone and connection before the first problem appears. Each step shows its own result and what to do next.",
    media: "prepare",
  },
  {
    title: "References inside the exam",
    body: "An offline C++ reference opens in the exam window, and the organizer can add a reference sheet. Nobody has to leave the app to look up a function.",
    media: "reference",
  },
  {
    title: "Help and news inside the app",
    body: "A help chat reaches the round’s staff from inside the app, even before sign-in. Announcements appear on screen, and each candidate confirms them.",
    media: "help",
  },
  {
    title: "A clear finish",
    body: "Before finishing, the app lists every problem and whether it has a submission. Afterwards it shows what the server recorded, and proctoring stops.",
    media: "finish",
  },
];

const integrityItems = [
  {
    title: "A locked exam window",
    body: "The exam runs full screen. Shortcuts that switch apps or take screenshots are blocked on supported systems. Leaving the window is recorded with a time.",
  },
  {
    title: "Other apps and screens",
    body: "Before entry, Access looks for screen recorders, remote desktop tools and debuggers, and asks the candidate to close them. The organizer decides whether a detected extra display blocks entry, warns or is only recorded.",
  },
  {
    title: "AI face and phone checks",
    body: "AI models on the candidate’s computer notice when no face, more than one face or a phone is in view. Photos go to the round’s staff at entry and exit, about every two minutes, and with camera alerts. There is no continuous video or audio recording.",
  },
  {
    title: "A person reviews every event",
    body: "An event is a prompt for someone to look. It proves nothing on its own. Staff see when it happened, with any photo, and decide what it means.",
  },
];

const organizerTabs: ScreenTab[] = [
  {
    id: "build",
    label: "Build the round",
    body: "Set the schedule, languages and scoring. Import candidates from a CSV, then issue and email their sign-in details.",
    media: "organize",
  },
  {
    id: "problems",
    label: "Bring your own problems",
    body: "Upload a Polygon package. The judge checks the checker, the tests and your tagged solutions. The portal publishes a contest only when every Polygon problem passes.",
    media: "problems",
  },
  {
    id: "watch",
    label: "Watch it live",
    body: "See who is in, who needs help and how each problem is going. Approve a candidate’s return, or post an announcement to everyone.",
    media: "monitor",
  },
  {
    id: "review",
    label: "Review and export",
    body: "Open the source behind any verdict. Rejudge the whole round, or only the submissions that ended in a system error. Export standings, submissions and the roster as CSV.",
    media: "review",
  },
];

const useCases = [
  {
    title: "Competition organizers",
    copy: "Run solo, team or performance rounds with the Polygon packages you already have. Freeze the board, handle incidents as they arrive and export the final standings.",
    link: "Run a coding contest",
    href: "/use-cases/coding-contests",
  },
  {
    title: "Hiring teams",
    copy: "Give every candidate the same problems and the same clock. Read their source and verdicts before the interview, then decide by your own criteria.",
    link: "Coding tests for hiring",
    href: "/use-cases/technical-hiring",
  },
  {
    title: "Universities",
    copy: "Hold a lab exam or a department contest with sign-ins you issue. Run an unscored practice round first, then export the results for grading.",
    link: "Programming exams in Access",
    href: "/use-cases/programming-exams",
  },
];

const capabilities = [
  {
    title: "Formats and scoring",
    items: [
      "Solo, team and performance rounds",
      "ICPC, IOI and weighted partial credit",
      "Interactive problems and subtasks",
      "Unscored practice rounds on the real judge",
      "Time limits scaled for each language",
      "Rejudge a whole round or only system errors",
    ],
  },
  {
    title: "Candidate workspace",
    items: [
      "C++17 to C++23, C17, Python, PyPy, Java 21",
      "Runs on samples and up to 20 custom cases",
      "Autosave on the device, with a server copy",
      "Earlier copies kept, with Restore",
      "Offline C++ reference and documentation assistant",
      "Light and dark themes",
    ],
  },
  {
    title: "Team rounds",
    items: [
      "Teams of one to five",
      "Lobby with discussion and part selection",
      "Voice chat inside the app",
      "Every part’s owner, status and verdict",
      "Team approval before submission",
      "Combined tests on the final program",
    ],
  },
  {
    title: "Integrity",
    items: [
      "Guided setup checks before entry",
      "Full-screen window and shortcut controls",
      "Checks for recorders and remote tools",
      "AI face and phone detection on the device",
      "Photos and timed events for staff review",
      "Paste from outside the editor blocked",
    ],
  },
  {
    title: "Organizer console",
    items: [
      "Schedule, scoring and leaderboard freeze",
      "Polygon package import and checks",
      "Candidate import and emailed sign-ins",
      "Live incidents, help and announcements",
      "Roles for each member of your team",
      "Source view and CSV exports",
    ],
  },
  {
    title: "Desktop app",
    items: [
      "Windows on Intel and AMD, 64-bit",
      "macOS 12 or later, Apple silicon and Intel",
      "Linux as DEB, RPM or AppImage",
      "Published SHA-256 checksums",
      "Readiness checks before the day",
      "Help chat before sign-in",
    ],
  },
];

const faqs = [
  {
    question: "What if a candidate’s internet drops?",
    answer: (
      <>
        They keep writing. Every edit is saved on the computer, and the server copy catches up when the connection returns. Run and Submit need a connection. If two copies ever conflict, for example after a change of computer, earlier versions are kept so the candidate can restore one.
      </>
    ),
  },
  {
    question: "How does a candidate know a submission counted?",
    answer: (
      <>
        The button changes to Judging only after the server has accepted the code. Every attempt then stays in their history with its verdict, and a judge failure is labelled as one rather than counted as a wrong answer.
      </>
    ),
  },
  {
    question: "Does the camera record all the time?",
    answer: (
      <>
        No. There is no continuous video, audio or screen recording, and no face matching. Access sends still photos at set moments, and people review them.{" "}
        <Link href={MONITORING_GUIDE_PATH}>See what Access checks and records</Link>.
      </>
    ),
  },
  {
    question: "What does the AI proctoring check?",
    answer: (
      <>
        Whether no face is in view, whether there is more than one, and whether a phone appears. The AI runs on the candidate’s computer and alerts your staff. A person decides what an alert means.{" "}
        <Link href="/use-cases/proctored-coding-tests">See how AI proctoring works</Link>.
      </>
    ),
  },
  {
    question: "Can software stop every attempt to cheat?",
    answer: (
      <>
        No, and we will not tell you it can. Access makes common shortcuts
        harder and gives your staff a record to review. Protection also differs
        between Windows, macOS and Linux. For a high-stakes round, we recommend
        invigilators in the room as well.
      </>
    ),
  },
  {
    question: "What do candidates need?",
    answer: (
      <>
        A Windows, macOS or Linux computer with a webcam, and the Access desktop
        app. The <Link href="/docs/system-requirements">system requirements</Link>{" "}
        list the details. The Windows installer is not code-signed, so Windows shows a warning. Check the file’s SHA-256 and follow your organizer’s instructions before installing. Ask candidates to install early and try a practice round.
      </>
    ),
  },
  {
    question: "How do we start, and what does it cost?",
    answer: (
      <>
        <Link href="/contact">Tell us about the round</Link>: the date, the
        format and roughly how many candidates. The{" "}
        <Link href="/pricing">pricing page</Link> explains what goes into a
        quote. If your team already has access, use{" "}
        <a href={ORGANIZER_SIGN_IN_URL}>Organizer sign in</a>.
      </>
    ),
  },
];

/** The hero picture shows only where the working demo does not fit. It stays
 * lazy, so wide screens skip it; this fetches it early on the rest. */
function PhoneHeroPreload() {
  const { src, width, height } = productMedia.workspace;
  const { props } = getImageProps({ src: src!, width, height, alt: "", sizes: "calc(100vw - 48px)", quality: 90 });
  return (
    <link rel="preload" as="image" media="(max-width: 959px)" imageSrcSet={props.srcSet} imageSizes={props.sizes} fetchPriority="high" />
  );
}

export default function HomePage() {
  return (
    <div className={styles.home} data-access-theme data-access-home>
      <StructuredData graph={[website, application(), questions(faqs)]} />
      <PhoneHeroPreload />
      <a href="#main-content" className={styles.skipLink}>
        Skip to content
      </a>
      <MarketingHeader />
      <main id="main-content" tabIndex={-1}>
        <section className={styles.hero} aria-labelledby="hero-title">
          <h1 id="hero-title">Run secure coding contests, tests and exams.</h1>
          <p className={styles.heroCopy}>
            Access is a desktop app with the editor, judge and AI proctoring
            built in. Your team sets up the round in a browser, watches it live
            and reviews every submission.
          </p>
          <div className={styles.heroActions}>
            <Link href="/contact" className={styles.primaryButton} data-count="plan">
              Plan a round
            </Link>
            <a href="#formats" className={styles.secondaryButton}>
              See the formats
            </a>
          </div>
          <p className={styles.reassurance}>
            You do not need a complete plan. A question is enough to start.
          </p>
          <p className={styles.proof}>{ASCENT_PROOF}</p>
          <p className={styles.returning}>
            Already invited?{" "}
            <a href={ACCESS_DOWNLOAD_URL}>Download the candidate app</a>
          </p>
          <div className={styles.heroLive}>
            <LiveWorkspace />
          </div>
          <div className={styles.heroShot}>
            <ProductShot
              name="workspace"
              caption={false}
              sizes="calc(100vw - 48px)"
            />
          </div>
          <p className={styles.exampleNote}>
            The screens below show Access with example data. Select any screen to
            enlarge it.
          </p>
        </section>

        <section
          id="formats"
          className={styles.section}
          aria-labelledby="formats-title"
        >
          <div className={styles.heading}>
            <h2 id="formats-title">Three ways to run a round</h2>
            <p>
              Pick the format that matches what you want to measure. All three use the same candidate app. Team and performance rounds use C++.
            </p>
          </div>
          <div className={styles.formats}>
            {formats.map((format) => (
              <article key={format.id} id={`${format.id}-round`}>
                <div className={styles.formatCopy}>
                  <p className={styles.formatName}>{format.name}</p>
                  <h3>{format.headline}</h3>
                  <p>{format.body}</p>
                  <ul>
                    {format.points.map((point) => (
                      <li key={point}>
                        <Check size={16} aria-hidden="true" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
                <ProductShot
                  name={format.media}
                  sizes="(max-width: 900px) calc(100vw - 48px), (max-width: 1280px) 58vw, 720px"
                />
              </article>
            ))}
          </div>
        </section>

        <section
          id="themes"
          className={`${styles.section} ${styles.themes}`}
          aria-labelledby="themes-title"
        >
          <div className={styles.heading}>
            <h2 id="themes-title">Light or dark</h2>
            <p>
              Candidates pick the theme that is easier on their eyes, on the
              home screen and during the round.
            </p>
          </div>
          <ProductShot
            name="home"
            spreadOnView
            sizes="(max-width: 1208px) calc(100vw - 48px), 1160px"
          />
        </section>

        <section
          id="candidates"
          className={styles.band}
          aria-labelledby="candidates-title"
        >
          <div className={styles.section}>
            <div className={styles.heading}>
              <h2 id="candidates-title">
                Candidates spend their time on the problems
              </h2>
              <p>
                Nobody should have to wonder whether their code is saved or a submission counted. The app tells them.
              </p>
            </div>
            <dl className={styles.promises}>
              <div>
                <dt>Code is saved twice</dt>
                <dd>
                  Every edit saves on the computer at once. A copy also goes to the server in the background, so work can follow a candidate to a spare machine.
                </dd>
              </div>
              <div>
                <dt>A retry is the same submission</dt>
                <dd>
                  If the connection drops after Submit, pressing it again is
                  matched to the first. The app tells the candidate where it
                  stands.
                </dd>
              </div>
            </dl>
            <div className={styles.grid}>
              {candidateItems.map((item) => (
                <article key={item.title}>
                  <ProductShot
                    name={item.media}
                    caption={false}
                    themes={false}
                    sizes="(max-width: 700px) calc(100vw - 48px), (max-width: 1208px) 46vw, 564px"
                  />
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="integrity"
          className={styles.section}
          aria-labelledby="integrity-title"
        >
          <div className={styles.heading}>
            <h2 id="integrity-title">What is checked, and who sees it</h2>
            <p>
              Candidates deserve to know this before they install anything. Events and photos go to the round’s staff, and a person reviews them.
            </p>
          </div>
          <div className={styles.integrity}>
            <ProductShot
              name="hardware"
              sizes="(max-width: 900px) calc(100vw - 48px), (max-width: 1280px) 56vw, 660px"
            />
            <dl>
              {integrityItems.map((item) => (
                <div key={item.title}>
                  <dt>{item.title}</dt>
                  <dd>{item.body}</dd>
                </div>
              ))}
            </dl>
          </div>
          <p className={styles.after}>
            Give candidates the full list before the day:{" "}
            <Link href={MONITORING_GUIDE_PATH}>what Access checks and records</Link>{" "}
            and <Link href="/security">security and privacy</Link>.
          </p>
        </section>

        <section
          id="organizers"
          className={styles.band}
          aria-labelledby="organizers-title"
        >
          <div className={styles.section}>
            <div className={styles.heading}>
              <h2 id="organizers-title">Run the round from one console</h2>
              <p>
                Your staff build the round, watch it and review it in the
                browser. Each person gets a role.
              </p>
            </div>
            <ScreenTabs label="Organizer console" tabs={organizerTabs} />
            <p className={styles.after}>
              <Link href="/product">Follow a round from setup to results</Link>
            </p>
          </div>
        </section>

        <section
          id="use-cases"
          className={styles.section}
          aria-labelledby="use-cases-title"
        >
          <div className={styles.heading}>
            <h2 id="use-cases-title">Who Access is for</h2>
            <p>
              The same workflow fits a contest, a hiring round and a lab exam.
            </p>
          </div>
          <div className={styles.useCases}>
            {useCases.map(({ title, copy, link, href }) => (
              <article key={title}>
                <h3>{title}</h3>
                <p>{copy}</p>
                <Link href={href}>{link}</Link>
              </article>
            ))}
          </div>
        </section>

        <section
          id="everything"
          className={styles.band}
          aria-labelledby="everything-title"
        >
          <div className={styles.section}>
            <div className={styles.heading}>
              <h2 id="everything-title">Everything in Access</h2>
              <p>
                What a round can use. Some features depend on how the round is
                set up, so ask us about the ones you need.
              </p>
            </div>
            <div className={styles.capabilities}>
              {capabilities.map((group) => (
                <div key={group.title}>
                  <h3>{group.title}</h3>
                  <ul>
                    {group.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          className={`${styles.section} ${styles.faq}`}
          aria-labelledby="faq-title"
        >
          <div>
            <h2 id="faq-title">Questions people ask first</h2>
            <p>
              More answers are in <Link href="/docs">the guides</Link>.
            </p>
          </div>
          <div className={styles.faqList}>
            {faqs.map(({ question, answer }) => (
              <details key={question}>
                <summary>
                  {question}
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div className={styles.faqAnswer}>{answer}</div>
              </details>
            ))}
          </div>
        </section>

        <section
          id="plan-your-round"
          className={styles.closing}
          aria-labelledby="closing-title"
        >
          <div>
            <h2 id="closing-title">Tell us about your round</h2>
            <p>
              Send the date, the format and roughly how many candidates. We reply
              within 48 hours.
            </p>
            <Link href="/contact" className={styles.primaryButton} data-count="plan">
              Plan a round
            </Link>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
