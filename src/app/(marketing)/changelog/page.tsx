import type { Metadata } from "next";
import { fetchLatestRelease } from "@/lib/releases";
import { downloadOptions } from "../download/download-options";
import Link from "next/link";
import { MarketingHeader } from "@/components/MarketingHeader";
import { MarketingFooter } from "@/components/MarketingFooter";
import { ACCESS_DOWNLOAD_URL } from "@/lib/product-links";
import button from "@/components/MainButton.module.css";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Release notes for the desktop app · Access by AMS",
  description:
    "What changed in the latest versions of the Access desktop app for Windows, macOS and Linux, with links to setup guides and downloads.",
};

// Reviewed against the desktop repository's CHANGELOG.md for that exact version.
const highlights: Record<string, string[]> = {
  "v6.3.1": [
    "Formulas show root signs, long arrows, braces and tall brackets.",
    "Format and Ctrl+S never change what a program does. For Python the Format button says why the code stays as it is.",
    "The result of Run custom comes into view when the run ends.",
    "An announcement stays open while you type, until you have closed it.",
    "The finish window names each problem whose last Submit did not arrive.",
    "A Submit that arrives after the end says that it was not counted.",
    "One refused answer of the server no longer closes the exam.",
    "Your own test cases are there again when the page loads again.",
    "A problem opens at its title, and again where you left it.",
    "A computer without a webcam is told so before the exam day, with what to do. An exam that your organizer permitted without a camera no longer asks for a face scan.",
    "A webcam that you plug in is opened without a click. When the webcam you have chosen comes back, also at another USB port, the app uses it again.",
    "The face scan says what is wrong with a picture that is black, too dark or too bright.",
    "A wrong clock and Remote Desktop are named early, with what to do about them.",
    "When a contest gets more time, a student who was still in it can enter again.",
    "An open practice session no longer stands above the real exam.",
    "A character that cannot be seen in the login ID does no harm, or is named.",
    "A corrected character in the password stays where you typed it.",
    "The privacy, terms and licences pages can be read to the end.",
    "On a slow computer, the checks of setup wait long enough for its answers, and a problem that you had open before comes back at once.",
    "Windows: the colours are right with older versions of WebView2. The device check is faster. The installers name the Windows they need.",
    "Linux: the screen stays on in an exam without a camera. A second start says who has the app open.",
    "macOS: a full disk says what to do before the exam.",
    "Install this version by hand, as before. The app does not announce it by itself.",
  ],
  "v6.3.0": [
    "Run and Submit keep their place in the exam. Notices about your code and your submission stand below the toolbar and no longer move or cover the buttons.",
    "When you open a problem again, undo, the cursor and your place in the code are back.",
    "The exam opens when the first problem is complete. Pictures of the other problems arrive afterwards, and a problem that still waits for one says so.",
    "Lists in a problem statement show their numbers and marks.",
    "The app asks before it deletes a kept copy of your code or a test case with content.",
    "The problem list says “Saved” and “Not saved” only when it is so.",
    "When you finish, the screen says that your session is over as soon as the server has answered. After that the app gives your computer back to you.",
    "The face scan says when you are too near, too far away or beside the guide.",
    "Home shows each device check as soon as it has a result. A device that nobody has checked is called “Not verified on this device”.",
    "In a low window, the camera picture comes into view. Before a team round, a long name stays inside its card.",
    "The privacy, terms and licences pages of the app can be read in the dark theme.",
    "The start waits for a shorter time on a slow network. When your sign-in has ended, the app says why.",
    "A help request from the sign-in screen carries the app version, the time on your computer and the result of your last try. The privacy page of the app names them, and what you enter in the form.",
    "Windows: Alt+Esc stays closed during the exam, also while you write code.",
    "Linux: the app no longer starts add-ons that are set up for all programs of your account. Where an X11 desktop still loads one into the page of the app, the Device screen says so.",
    "Install this version by hand, as before. The app does not announce it by itself.",
  ],
  "v6.2.3": [
    "The back and forward buttons of a mouse do nothing in the app. In setup, while you wait for the start and in the exam, the screen stays as it is.",
    "Linux: on some versions of WebKitGTK, such as those of Ubuntu 22.04, the exam page could end or stand still while the face and phone checks were starting. This is now much less likely.",
    "Linux: if the page of the app ends all the same, it is loaded again. In the exam, the code saved on this computer is there again and the exam stays locked. During setup, you begin setup again.",
    "Linux: install all system updates before you install the app. The .deb asks for WebKitGTK 2.40 or newer, which Ubuntu 22.04 gets with its updates.",
    "A press on the problem that is already open keeps the language you have chosen.",
    "When a saved copy of your code may not have arrived, the code is sent again.",
    "A Wi-Fi sign-in page is no longer taken for the exam server.",
    "The hints of the problem list no longer cover the next problem.",
    "Windows: Home says “Not allowed in most contests” when it finds a second monitor or a remote access program. Setup decides by the contest’s rules.",
    "When the camera or the face check fails, setup says so once, at the top, with the reason and what to do next.",
    "The last step of setup lists what is ready and what is left. “Must fix” stands only where there is something to fix.",
    "Home says “Must fix” for a check that setup would refuse and “Warning” for the rest.",
    "“Resume” is the main button on Home when you can go back into a contest.",
    "An exam password that is pasted as a whole, or filled in by a password manager, is kept as it is.",
    "A Run that passes no longer says “Accepted”. It says that the samples or your own tests passed, and that a run is not a submission.",
    "The Submit button says what happened. “Submit again” means that nobody knows yet whether your code arrived; pressing it again does not count twice.",
    "“Submitted” means that your code arrived, and stays until you change the code. “Submit Failed” is only shown when the submission failed.",
    "The new Access logo, in the app and as its icon.",
    "Install this version by hand, as before. The app does not announce it by itself.",
  ],
  "v6.1.2": [
    "When the exam server cannot be reached, you can go on writing. A line above the editor says that your code is kept on this computer, and when to submit.",
    "When the server refuses one saved draft, the other problems are still saved.",
    "A camera that another program was using is tried again by itself, and a camera that stops sending pictures is called that.",
    "Photos that are due while you have no connection are kept until the app closes, up to six of them, and sent when the connection is back.",
    "When staff let you continue past a check, it works while you wait at that step. You do not have to start again.",
    "The picture of the face check is no longer written to your disk, and pictures that older versions left there are removed.",
    "Install this version by hand, as before. The app does not announce it by itself.",
  ],
  "v6.1.1": [
    "If another program gets in front of the exam, the exam comes back by itself on Windows, on a Mac, and on Linux with GNOME.",
    "Linux: the app no longer closes when the camera starts. With some cameras 6.1.0 could, so please install this version.",
    "Linux: the check for phones works. It did not run there before.",
    "A camera that hangs is noticed, and you are told.",
    "The photo at the start is sent again when it did not arrive.",
    "Install this version by hand, as before. The app does not announce it by itself.",
  ],
  "v6.1.0": [
    "Setup names the programs to close, and tells you before the exam what on your computer or network would not work.",
    "Touchpads work for pointing, clicking, dragging and scrolling.",
    "Your code is kept and sent also when the disk is full. After a restart, Resume on the home page takes you back into a contest that is still running.",
    "What you copy in the exam can be pasted for the whole session, also from the built-in reference.",
    "The camera check no longer says that nobody is there when you bend over your paper.",
    "Your computer gets its network and shortcuts back after the exam, also after a crash.",
    "Staff read which known programs were open, whether a window lay over the exam, and whether a second screen was connected.",
    "Install this version by hand, as before.",
  ],
  "v6.0.1": [
    "The privacy policy inside the app now says which photos are sent during a proctored session, and when. 6.0.0 already sent them; the policy did not say so.",
    "The policy also explains that there is no continuous recording, and that team voice goes live to teammates and is not recorded.",
    "Nothing else changed. If you already have 6.0.0, you can keep using it.",
  ],
  "v6.0.0": [
    "Your newest code is never replaced by an older copy. If Access cannot tell which is newer, it keeps both and offers Restore.",
    "Code keeps saving while you are offline and is sent when you are back.",
    "A Submit that is repeated after a dropped connection is matched to the first one.",
    "Results name the failing test, and interactive problems that wait too long say so.",
    "Resume takes you straight back into the round when the server allows it.",
    "Each setup problem explains what went wrong and what to do next.",
    "After Finish, proctoring stops and the screen shows what the server recorded.",
    "If your sign-in expires during a Run or Submit, the message says exactly what is saved.",
  ],
};

export const revalidate = 300;
export default async function ChangelogPage() {
  const release = await fetchLatestRelease();
  const options = downloadOptions(release).filter(option => option.files.length + option.alternatives.length);
  const count = options.reduce((total, option) => total + option.files.length + option.alternatives.length, 0);
  const date = release ? new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(release.publishedAt)) : "";
  return (
    <>
      <MarketingHeader />
      <main id="changelog-content" tabIndex={-1} className={styles.page}>
        <div className={styles.container}>
          <header className={styles.hero}>
            <p className={styles.eyebrow}>Changelog</p>
            <h1>Product updates.</h1>
            <p>Public release notes for Access.</p>
          </header>

          {release ? (
            <article className={styles.notice} data-public-release={release.version} aria-labelledby="release-status">
              <p className={styles.eyebrow}>Release availability</p>
              <h2 id="release-status">Access {release.version}</h2>
              <time dateTime={release.publishedAt}>{date}</time>
              <p>{count ? `${count} desktop installers are available for this release.` : "Installer availability is being updated for this release."}
                {" "}The packages below come from the current published release.</p>
              <dl className={styles.releasePlatforms}>
                {options.map(option => (
                  <div key={option.id}>
                    <dt>{option.name}</dt>
                    <dd>{[...option.files, ...option.alternatives].map(file => file.detail).join("; ")}</dd>
                  </div>
                ))}
              </dl>
              <p>Check the filename, processor and requirements before installing.
                The downloads page includes file sizes and published SHA-256 checksums where available.</p>
              <div className={styles.releaseLinks}>
                <a href={ACCESS_DOWNLOAD_URL} className={button.main}>View current downloads</a>
                <Link href="/docs/verify-download">Verify a download</Link>
                <Link href="/docs/system-requirements">System requirements</Link>
              </div>
              {highlights[release.version] && (
                <div data-release-highlights>
                  <h3>What changed</h3>
                  <ul className={styles.highlights}>
                    {highlights[release.version].map(item => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              )}
            </article>
          ) : (
            <section className={styles.notice} aria-labelledby="release-status">
              <h2 id="release-status">Release information is temporarily unavailable.</h2>
              <p>We could not confirm the current release. Try again shortly or contact the team if you need a specific version.</p>
              <a href={ACCESS_DOWNLOAD_URL} className={button.main}>Check downloads</a>
            </section>
          )}

          <section className={styles.help} aria-labelledby="setup-guidance">
            <div>
              <h2 id="setup-guidance">Preparing for an assessment?</h2>
              <p>
                Use the candidate guide for setup and readiness checks, or the
                organizer guide to understand the assessment workflow.
              </p>
            </div>
            <div className={styles.links}>
              <Link href="/docs/candidate-setup">Candidate setup guide</Link>
              <Link href="/docs/organize-assessment">Organizer guide</Link>
            </div>
          </section>
          <p className={styles.contact}>
            Have a question about a specific version?{" "}
            <Link href="/contact">Contact the team</Link>.
          </p>
        </div>
      </main>
      <MarketingFooter />
    </>
  );
}
