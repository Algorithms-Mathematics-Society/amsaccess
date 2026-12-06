"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { MarkdownPreview } from "@/components/MarkdownPreview";
import type { ContestProblem } from "@/lib/orgTypes";

/** A contest problem exactly as the room shows it.
 *
 *  Staff answering "why is nobody solving P2" need the statement the
 *  contestant is reading, not the authoring draft: the two diverge the
 *  moment a contest is repointed, and the draft is the one that lies.
 *  This renders the contest's own projection, which is what was served.
 */
export function ContestProblemModal({
  problem,
  onClose,
}: {
  problem: ContestProblem;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const samples = problem.samples ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${problem.label}. ${problem.title}`}
        className="my-4 w-full max-w-3xl rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {problem.label}
            </p>
            <h2 className="truncate text-base font-semibold text-slate-900">
              {problem.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {problem.time_limit_ms} ms · {problem.memory_limit_mb} MB ·{" "}
              {problem.score} points
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="px-5 py-4">
          {problem.statement_md ? (
            <MarkdownPreview value={problem.statement_md} tone="light" />
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center text-sm text-slate-500">
              This problem carries no statement in the contest.
            </p>
          )}

          {samples.length > 0 && (
            <section className="mt-6">
              <h3 className="mb-2 text-sm font-semibold text-slate-900">
                Samples
              </h3>
              <div className="space-y-3">
                {samples.map((sample, i) => (
                  <div
                    key={sample.label ?? i}
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    <div>
                      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                        Input {sample.label ?? i + 1}
                      </p>
                      <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
                        {sample.input}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                        Output
                      </p>
                      <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
                        {sample.output}
                      </pre>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
