"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Loader2,
} from "lucide-react";
import { AMS_TEAM_EMAIL } from "@/lib/ams-contact";
import { count } from "@/lib/client/count";
import button from "@/components/MainButton.module.css";
import styles from "./Contact.module.css";

const topics = [
  {
    value: "Sales",
    label: "Plan a round",
    title: "Tell us about your round.",
    hint: "Include the date, the format or any question, if you have them.",
  },
  {
    value: "Support",
    label: "Product help",
    title: "Describe the problem.",
    hint: "What were you trying to do, and what happened instead? You can include your device and any visible error message.",
  },
  {
    value: "Security",
    label: "Security & privacy",
    title: "Send your question or concern.",
    hint: "What would you like to understand or report? Leave out passwords, access tokens, and private assessment material.",
  },
] as const;
/** What a visitor plans. A button elsewhere can choose one: /contact?for=exam */
const plans = [
  { value: "contest", label: "Contest" },
  { value: "hiring", label: "Hiring round" },
  { value: "exam", label: "Exam" },
  { value: "unsure", label: "Not sure yet" },
] as const;
type Plan = (typeof plans)[number]["value"];
type Topic = (typeof topics)[number]["value"];

export function ContactForm({ intro }: { intro: ReactNode }) {
  const [category, setCategory] = useState<Topic>("Sales");
  const [plan, setPlan] = useState<Plan | "">("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const [sentEmail, setSentEmail] = useState("");
  const busy = useRef(false);
  const started = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const topic = topics.find((item) => item.value === category)!;

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("for");
    const known = plans.find(({ value }) => value === asked);
    if (known) setPlan(known.value);
  }, []);

  useEffect(() => {
    if (status === "sent" || error) feedback.current?.focus();
  }, [status, error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") || "").trim();
    const email = String(data.get("email") || "").trim();
    const message = String(data.get("message") || "").trim();
    if (!name || !message) {
      setError(
        "Please add your name and a short message. Your details are still here.",
      );
      return;
    }
    const planned =
      category === "Sales" ? plans.find(({ value }) => value === plan) : null;
    busy.current = true;
    setError("");
    setStatus("sending");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          name,
          email,
          message: planned ? `Planning: ${planned.label}\n\n${message}` : message,
          category,
          organization: String(data.get("organization") || "").trim(),
          expectedRoundVolume:
            category === "Sales"
              ? String(data.get("expectedRoundVolume") || "Not sure yet")
              : "Not sure yet",
          _hp: String(data.get("_hp") || ""),
        }),
      });
      if (!response.ok) {
        setError(
          response.status === 429
            ? "Please wait a moment before trying again. Your message is still here, or you can email us directly."
            : "We couldn’t confirm your message was sent. Your details are still here. Try again or email us directly.",
        );
        setStatus("idle");
        return;
      }
      const result = await response.json();
      if (result?.ok !== true || result?.data?.delivered !== true)
        throw new Error("Unconfirmed submission");
      setSentEmail(email);
      form.reset();
      setPlan("");
      started.current = false;
      setStatus("sent");
      count("form_sent");
    } catch {
      setError(
        "We couldn’t confirm your message was sent. Your details are still here. Check your connection, try again, or email us directly.",
      );
      setStatus("idle");
    } finally {
      window.clearTimeout(timeout);
      busy.current = false;
    }
  }

  return (
    <div className={styles.contactArea}>
      <form
        ref={formRef}
        onSubmit={submit}
        onInput={() => {
          if (started.current) return;
          started.current = true;
          count("form_started");
        }}
        className={styles.contactForm}
        aria-label="Contact Access"
        aria-busy={status === "sending"}
      >
        <div className={styles.conversation}>
          <aside className={styles.context}>
            {intro}
            <div className={styles.nextSteps}>
              <h2>What happens next</h2>
              <ol>
                <li>
                  <span>01</span>
                  <p>Your message goes to the Access team.</p>
                </li>
                <li>
                  <span>02</span>
                  <p>We reply by email within 48 hours.</p>
                </li>
              </ol>
            </div>
          </aside>

          <div className={styles.formPanel}>
            {status === "sent" ? (
              <div
                className={styles.success}
                ref={feedback}
                tabIndex={-1}
                role="status"
              >
                <span className={styles.successIcon}>
                  <Check size={24} aria-hidden="true" />
                </span>
                <p className={styles.eyebrow}>Message sent</p>
                <h2>Thank you for your message.</h2>
                <p>
                  Your message is on its way to the team. We reply to{" "}
                  <strong>{sentEmail}</strong> within 48 hours.
                </p>
                <p>There’s no need to send it again.</p>
                <button
                  type="button"
                  className={button.second}
                  onClick={() => {
                    setStatus("idle");
                    setSentEmail("");
                    requestAnimationFrame(() =>
                      formRef.current
                        ?.querySelector<HTMLInputElement>("[name=name]")
                        ?.focus(),
                    );
                  }}
                >
                  Send another message{" "}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <>
                <Choices
                  legend="How can we help?"
                  name="category"
                  options={topics}
                  chosen={category}
                  disabled={status === "sending"}
                  onChoose={(value) => {
                    setCategory(value);
                    setError("");
                  }}
                />
                <div className={styles.formHeading}>
                  <h2>{topic.title}</h2>
                  <span>Only three required fields.</span>
                </div>
                {category === "Support" && (
                  <p className={styles.contextNote}>
                    In a live assessment? Contact your organizer for
                    round-specific help. This form is not a live support
                    channel.
                  </p>
                )}
                {category === "Security" && (
                  <p className={styles.contextNote}>
                    You may find the answer on the{" "}
                    <Link href="/security">security & privacy page</Link>.
                  </p>
                )}
                <fieldset
                  className={styles.fields}
                  disabled={status === "sending"}
                >
                  <legend className={styles.srOnly}>
                    Your contact details and message
                  </legend>
                  {category === "Sales" && (
                    <Choices
                      legend="What are you planning?"
                      name="plan"
                      options={plans}
                      chosen={plan}
                      disabled={false}
                      onChoose={setPlan}
                    />
                  )}
                  <div className={styles.fieldRow}>
                    <div className={styles.field}>
                      <label htmlFor="contact-name">Name</label>
                      <input
                        id="contact-name"
                        name="name"
                        autoComplete="name"
                        maxLength={120}
                        required
                      />
                    </div>
                    <div className={styles.field}>
                      <label htmlFor="contact-email">Email</label>
                      <input
                        id="contact-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        maxLength={180}
                        required
                      />
                    </div>
                  </div>
                  <div className={styles.fieldRow}>
                    <div className={styles.field}>
                      <label htmlFor="contact-organization">
                        Organization <span>Optional</span>
                      </label>
                      <input
                        id="contact-organization"
                        name="organization"
                        autoComplete="organization"
                        maxLength={160}
                      />
                    </div>
                    <div className={styles.field} hidden={category !== "Sales"}>
                      <label htmlFor="contact-volume">
                        Candidates per round <span>Optional</span>
                      </label>
                      <select
                        id="contact-volume"
                        name="expectedRoundVolume"
                        defaultValue="Not sure yet"
                      >
                        <option>Not sure yet</option>
                        <option value="< 100">Fewer than 100</option>
                        <option value="100-1,000">100 to 1,000</option>
                        <option value="1,000+">More than 1,000</option>
                      </select>
                    </div>
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="contact-message">Message</label>
                    <p id="message-hint" className={styles.fieldHint}>
                      {topic.hint}
                    </p>
                    <textarea
                      id="contact-message"
                      name="message"
                      rows={5}
                      maxLength={3900}
                      required
                      aria-describedby="message-hint message-safety"
                    />
                    <p id="message-safety" className={styles.safety}>
                      Please don’t include passwords, candidate records, or
                      confidential assessment content.
                    </p>
                  </div>
                  <div className={styles.honeypot} aria-hidden="true">
                    <label htmlFor="contact-website">
                      Leave this field empty
                    </label>
                    <input
                      id="contact-website"
                      name="_hp"
                      tabIndex={-1}
                      autoComplete="off"
                    />
                  </div>
                </fieldset>
                {error && (
                  <div
                    className={styles.error}
                    role="alert"
                    ref={feedback}
                    tabIndex={-1}
                  >
                    <p>{error}</p>
                    <a href={"mailto:" + AMS_TEAM_EMAIL}>
                      Email {AMS_TEAM_EMAIL}{" "}
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                  </div>
                )}
                <div className={styles.submitRow}>
                  <button
                    className={`${button.main} ${styles.submit}`}
                    type="submit"
                    disabled={status === "sending"}
                  >
                    {status === "sending" ? (
                      <>
                        Sending…{" "}
                        <Loader2
                          className={styles.spinner}
                          size={16}
                          aria-hidden="true"
                        />
                      </>
                    ) : (
                      <>
                        Send message <ArrowRight size={16} aria-hidden="true" />
                      </>
                    )}
                  </button>
                  <p>
                    <strong>We reply within 48 hours.</strong>
                    <br />
                    <Link href="/privacy#information">
                      Read the privacy notice
                    </Link>
                  </p>
                </div>
                <span className={styles.srOnly} role="status">
                  {status === "sending"
                    ? "Sending your message. Please wait."
                    : ""}
                </span>
              </>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

function Choices<Value extends string>({
  legend,
  name,
  options,
  chosen,
  disabled,
  onChoose,
}: {
  legend: string;
  name: string;
  options: readonly { value: Value; label: string }[];
  chosen: Value | "";
  disabled: boolean;
  onChoose: (value: Value) => void;
}) {
  return (
    <fieldset className={styles.choices} disabled={disabled}>
      <legend>{legend}</legend>
      <div>
        {options.map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name={name}
              value={value}
              checked={chosen === value}
              onChange={() => onChoose(value)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
