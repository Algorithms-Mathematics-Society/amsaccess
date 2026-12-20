import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, BookOpen } from "lucide-react";
import { MarketingHeader } from "@/components/MarketingHeader";
import { MarketingFooter } from "@/components/MarketingFooter";
import { ACCESS_DOWNLOAD_URL } from "@/lib/product-links";
import { AMS_TEAM_EMAIL, AMS_PARTNERS_EMAIL } from "@/lib/ams-contact";
import { ContactForm } from "./ContactForm";
import { contactEntry } from "@/lib/contact-entry";
import styles from "./Contact.module.css";

export const metadata: Metadata = {
  title: "Contact the Access team · Access by AMS",
  description:
    "Plan a coding contest, hiring test or programming exam with the Access team, get help with the app, or report a security or privacy concern.",
};

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const entry = contactEntry(await searchParams);
  return (
    <>
      <MarketingHeader />
      <main id="contact-content" tabIndex={-1} className={styles.page}>
        <div className={styles.container}>
          <header className={styles.hero}>
            <p className={styles.eyebrow}>Contact Access</p>
            <h1>
              Contact the{" "}<br />
              <span>Access team.</span>
            </h1>
            <p>
              Ask about running an assessment, get product help, or send a
              security question.
              <br className={styles.desktopBreak} /> Use the form below or email
              us directly.
            </p>
            <a href="#candidate-help" className={styles.candidateJump}>
              Invited to an assessment? Find candidate help
              <ArrowDown size={14} aria-hidden="true" />
            </a>
          </header>
          <section className={styles.directContact} aria-labelledby="email-title">
            <h2 id="email-title">Email the right team.</h2>
            <div className={styles.emailRoutes}>
              <article>
                <h3>General enquiries & product help</h3>
                <p>For questions about AMS, Access or a new assessment.</p>
                <a href={"mailto:" + AMS_TEAM_EMAIL}>
                  {AMS_TEAM_EMAIL} <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </article>
              <article>
                <h3>Partners & sponsorships</h3>
                <p>For existing partners and sponsorship enquiries.</p>
                <a href={"mailto:" + AMS_PARTNERS_EMAIL}>
                  {AMS_PARTNERS_EMAIL} <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </article>
            </div>
          </section>
          <ContactForm initialCategory={entry.category} signInHelp={entry.signInHelp} />
          <section
            className={styles.candidate}
            id="candidate-help"
            aria-labelledby="candidate-title"
          >
            <div className={styles.candidateIcon}>
              <BookOpen size={22} strokeWidth={1.5} aria-hidden="true" />
            </div>
            <div>
              <p className={styles.eyebrow}>Taking an assessment?</p>
              <h2 id="candidate-title">Help with your assessment.</h2>
              <p>
                For invitations, schedules, results, or help during a live
                round, contact the organizer who invited you. For device setup
                and getting ready, start with the candidate guides.
              </p>
              <div className={styles.candidateLinks}>
                <Link href="/docs/candidate-setup">
                  Candidate setup guide{" "}
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
                <a href={ACCESS_DOWNLOAD_URL}>
                  Download Access <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              </div>
            </div>
          </section>
        </div>
      </main>
      <MarketingFooter />
    </>
  );
}
