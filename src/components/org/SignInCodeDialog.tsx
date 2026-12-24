"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { reportOrgResponse } from "@/lib/client/orgPolling";
import {
  SIGN_IN_CODE_MINUTES,
  codeGroups,
  parseSignInCode,
  signInCodeProblem,
  timeLeft,
  type SignInCode,
} from "@/lib/client/signInCode";

export type SignInCodePerson = {
  login_id: string;
  display_name: string;
  college: string;
};

type Step =
  | { name: "check" }
  | { name: "creating" }
  | { name: "code"; issued: SignInCode }
  | { name: "expired" }
  | { name: "problem"; message: string };

/**
 * Check who it is, then show a one-time sign-in code to read out.
 *
 * The code lives only in this component's state. It is dropped when it
 * expires, and with the component when the dialog closes, so mount this only
 * while it is open.
 */
export function SignInCodeDialog({
  contestUid,
  person,
  onClose,
}: {
  contestUid: string;
  person: SignInCodePerson;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>({ name: "check" });
  const [now, setNow] = useState(0);
  const titleId = useId();
  const request = useRef<AbortController | null>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.addEventListener("ams:org-session-reset", onClose);
    return () => window.removeEventListener("ams:org-session-reset", onClose);
  }, [onClose]);
  useEffect(() => () => request.current?.abort(), []);

  // Each step replaces the button that was just pressed. Without this, focus
  // falls out of the dialog and Escape stops closing it.
  useEffect(() => {
    if (step.name !== "check") body.current?.focus();
  }, [step.name]);

  const deadline = step.name === "code" ? step.issued.deadline : null;
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => {
      if (Date.now() >= deadline) setStep({ name: "expired" });
      else setNow(Date.now());
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  async function create() {
    // State alone cannot stop two clicks in the same turn.
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setStep({ name: "creating" });
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    let next: Step;
    try {
      const response = await fetch(
        `/api/org/contests/${encodeURIComponent(contestUid)}/participants/${encodeURIComponent(person.login_id)}/sign-in-code`,
        { method: "POST", cache: "no-store", signal: controller.signal },
      );
      reportOrgResponse(response.status);
      const data: unknown = await response.json().catch(() => null);
      const issued = response.ok
        ? parseSignInCode(data, response.headers.get("Date"), Date.now())
        : null;
      const reason = (data as { error?: unknown } | null)?.error;
      next = issued
        ? { name: "code", issued }
        : {
            name: "problem",
            message: signInCodeProblem(
              response.ok ? 0 : response.status,
              typeof reason === "string" ? reason : "",
            ),
          };
    } catch {
      next = { name: "problem", message: signInCodeProblem(0, "") };
    } finally {
      window.clearTimeout(timeout);
      request.current = null;
    }
    setNow(Date.now());
    setStep(next);
  }

  const action =
    step.name === "check"
      ? "Checked, create code"
      : step.name === "problem"
        ? "Try again"
        : step.name === "expired"
          ? "Create a new code"
          : null;

  return (
    <Modal
      open
      onClose={onClose}
      labelledBy={titleId}
      cardClassName="max-w-md"
    >
      <div className="overflow-y-auto p-5 text-left">
        <h2
          id={titleId}
          className="break-words text-base font-semibold text-slate-950"
        >
          Sign-in code for {person.display_name}
        </h2>
        <div
          ref={body}
          tabIndex={-1}
          className="mt-3 space-y-3 text-sm text-slate-700 focus:outline-none"
        >
          {step.name === "check" && (
            <>
              <p className="font-medium text-slate-950">
                Check their name, college and registered phone number first.
              </p>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 [&>dd]:break-words [&>dd]:text-slate-950 [&>dt]:text-slate-600">
                <dt>Name</dt>
                <dd>{person.display_name}</dd>
                <dt>College</dt>
                <dd>{person.college || "Not on file"}</dd>
                <dt>Phone</dt>
                <dd>Not shown here. Use your registration list.</dd>
              </dl>
              <p>
                Anyone with this code and their email address can sign in as
                them. Ask them for these details; do not read them out.
              </p>
            </>
          )}

          {step.name === "creating" && (
            <p role="status" className="flex items-center gap-2 py-4">
              <Loader2
                aria-hidden="true"
                className="h-4 w-4 motion-safe:animate-spin"
              />
              Creating a code…
            </p>
          )}

          {step.name === "code" && (
            <>
              <div className="rounded-xl bg-slate-950 px-4 py-5 text-center text-white">
                {/* Spaced with CSS, so selecting it still gives plain digits. */}
                <p
                  data-testid="sign-in-code"
                  className="select-all font-mono text-[30px] font-semibold leading-tight tabular-nums tracking-[0.05em] selection:bg-white selection:text-slate-950 sm:text-[40px]"
                >
                  <span>{codeGroups(step.issued.code)[0]}</span>
                  <wbr />
                  <span className="ml-[0.3em]">
                    {codeGroups(step.issued.code)[1]}
                  </span>
                </p>
                <p className="mt-3 text-sm text-slate-300">
                  Expires in{" "}
                  <span className="tabular-nums">
                    {timeLeft(step.issued.deadline - now)}
                  </span>
                </p>
              </div>
              <p className="font-medium text-slate-950">
                Tell them to do this in the app:
              </p>
              <ol className="list-decimal space-y-1 pl-5">
                <li>
                  First type their own email address, the one on the roster, and
                  ask for a code.
                </li>
                <li>Then type this code instead of the emailed one.</li>
              </ol>
              <p>
                It works once, for {SIGN_IN_CODE_MINUTES} minutes. A new code
                replaces it. Closing this clears it from the screen.
              </p>
            </>
          )}

          {step.name === "expired" && (
            <p role="status">
              That code has expired and no longer works. Create a new one if
              they still need to sign in.
            </p>
          )}

          {step.name === "problem" && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700"
            >
              {step.message}
            </p>
          )}
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
          >
            {step.name === "check" || step.name === "creating"
              ? "Cancel"
              : "Close"}
          </button>
          {action && (
            <button
              type="button"
              onClick={() => void create()}
              className="min-h-10 rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              {action}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
