import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { notFound } from "next/navigation";
import { MarketingFooter } from "@/components/MarketingFooter";
import { MarketingHeader } from "@/components/MarketingHeader";
import { ProductLoop } from "@/components/ProductLoop";
import { MONITORING_GUIDE_PATH } from "@/lib/assessment-information";
import { breadcrumbs, questions, StructuredData } from "@/lib/structured-data";
import { getUseCase, useCases } from "@/lib/use-cases";
import button from "@/components/MainButton.module.css";
import styles from "../../product/page.module.css";

type Props = { params: Promise<{ slug: string }> };
const WIDE = "(max-width: 1208px) calc(100vw - 48px), 1160px";

export const dynamicParams = false;
export const generateStaticParams = () => useCases.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = getUseCase((await params).slug);
  return page ? { title: page.metaTitle, description: page.metaDescription } : {};
}

function Details({ items }: { items: { title: string; body: string }[] }) {
  return (
    <dl className={styles.details} data-columns={items.length}>
      {items.map((item) => (
        <div key={item.title}>
          <dt>{item.title}</dt>
          <dd>{item.body}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function UseCasePage({ params }: Props) {
  const page = getUseCase((await params).slug);
  if (!page) notFound();
  const others = useCases.filter((item) => item !== page);
  return (
    <div className={styles.product} data-access-theme>
      <StructuredData
        graph={[
          breadcrumbs([[page.name, `/use-cases/${page.slug}`]]),
          questions(page.questions.map((item) => ({ question: item.title, answer: item.body }))),
        ]}
      />
      <MarketingHeader pageHasButton />
      <main id="use-case-main">
        <section className={styles.hero} aria-labelledby="use-case-title">
          <h1 id="use-case-title">{page.title}</h1>
          <p>{page.answer}</p>
          <div className={styles.heroActions}>
            <Link className={button.main} href={page.action.href} data-count="plan">
              {page.action.label}
            </Link>
          </div>
          {page.proof && <p className={styles.proof}>{page.proof}</p>}
        </section>

        <section className={styles.lead}>
          <div className={styles.container}>
            <ProductLoop name={page.media} priority sizes={WIDE} />
          </div>
        </section>

        <section className={styles.stage} aria-labelledby="fit-title">
          <div className={styles.container}>
            <div className={styles.heading}>
              <h2 id="fit-title">{page.fitTitle}</h2>
            </div>
            <Details items={page.fit} />
          </div>
        </section>

        <section className={styles.stage} aria-labelledby="steps-title">
          <div className={styles.container}>
            <div className={styles.heading}>
              <h2 id="steps-title">{page.stepsTitle}</h2>
            </div>
            <ProductLoop name={page.stepsMedia} sizes={WIDE} />
            <ol className={styles.details} data-columns={page.steps.length}>
              {page.steps.map((step, index) => (
                <li key={step.title}>
                  <h3>{index + 1}. {step.title}</h3>
                  <p>{step.body}</p>
                </li>
              ))}
            </ol>
            <p className={styles.more}>
              <Link href={page.guide.href}>{page.guide.label}</Link>
            </p>
          </div>
        </section>

        <section className={styles.stage} aria-labelledby="limits-title">
          <div className={styles.container}>
            <div className={styles.heading}>
              <h2 id="limits-title">{page.limitsTitle}</h2>
            </div>
            <Details items={page.limits} />
            <p className={styles.more}>
              <Link href={MONITORING_GUIDE_PATH}>See what Access checks and records</Link>
            </p>
          </div>
        </section>

        <section className={styles.stage} aria-labelledby="questions-title">
          <div className={styles.container}>
            <div className={styles.heading}>
              <h2 id="questions-title">Common questions</h2>
            </div>
            <Details items={page.questions} />
            <p className={styles.more}>
              Also see{" "}
              {others.map((item) => (
                <Fragment key={item.slug}>
                  <Link href={`/use-cases/${item.slug}`}>{item.name}</Link>,{" "}
                </Fragment>
              ))}
              and{" "}
              <Link href="/product">how a round runs</Link>.
            </p>
          </div>
        </section>

        <section className={styles.closing} aria-labelledby="use-case-contact-title">
          <div className={styles.container}>
            <h2 id="use-case-contact-title">Tell us about your round</h2>
            <p>Send the date, the format and roughly how many candidates. A question is enough to start. We reply within 48 hours.</p>
            <div className={styles.actions}>
              <Link className={`${button.main} ${button.light}`} href={page.action.href} data-count="plan">{page.action.label}</Link>
              <Link href="/pricing">See how pricing works</Link>
            </div>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
