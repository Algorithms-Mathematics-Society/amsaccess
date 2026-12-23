"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import type { CpBuildReport, ProblemVersion } from "@/lib/orgTypes";

/** The report is whatever the judge wrote, and ams-api stores a bare
 *  `{ok, errors}` when the judge sends nothing. A list that is missing is
 *  read as empty rather than taking the whole problems page down with it. */
function lines(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((line): line is string => typeof line === "string")
    : [];
}

/** What a setter needs to know about a Polygon version at a glance.
 *
 * Verification runs on the judge after upload: checker and validators
 * compile, every test validates, missing answers are generated from the main
 * solution, and every tagged solution gets the verdict its tag promises.
 * Until that passes a contest holding it cannot be published, so the status
 * is the first thing on the row and the reason for a failure is one click
 * away rather than in a log somewhere.
 */
export function CpVersionStatus({
  problemUid,
  version,
  onChange,
}: {
  problemUid: string;
  version: ProblemVersion;
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = version.build_status ?? "pending";
  const report = version.build_report ?? null;
  const cp = version.cp ?? null;

  async function rebuild() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/org/problems/${problemUid}/versions/${version.uid}/rebuild`, {
        method: "POST",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Could not start a rebuild.");
      }
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start a rebuild.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-xs font-medium text-indigo-700">
          Polygon
        </span>
        <StatusChip status={status} />
        {cp?.interactive && (
          <span className="rounded bg-violet-100 px-1.5 py-0.5 text-xs font-medium text-violet-700">
            interactive
          </span>
        )}
        {cp && cp.max_score > 0 && (
          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-700">
            {cp.max_score} pts · {(Array.isArray(cp.subtasks) ? cp.subtasks : []).filter((g) => g?.points).length} subtasks
          </span>
        )}
        {cp && (
          <span className="text-xs text-slate-500">
            {cp.test_count} tests · {cp.sample_count} samples
            {cp.input_file ? ` · reads ${cp.input_file}` : ""}
            {cp.output_file ? ` · writes ${cp.output_file}` : ""}
          </span>
        )}
        {report && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-0.5 text-xs text-slate-500 hover:text-slate-900"
          >
            {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            Verification report
          </button>
        )}
        {(status === "ready" || status === "failed") && (
          <button
            type="button"
            onClick={rebuild}
            disabled={busy}
            title="Run the verification again"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-40"
          >
            <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
            Re-verify
          </button>
        )}
      </div>
      {status === "failed" && report && lines(report.errors).length > 0 && !open && (
        <p className="mt-1 text-xs text-red-700">{lines(report.errors)[0]}</p>
      )}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      {open && report && <Report report={report} />}
    </div>
  );
}

export function StatusChip({ status }: { status: string }) {
  if (status === "ready") {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-3 w-3" /> verified
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700">
        <XCircle className="h-3 w-3" /> verification failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
      <Loader2 className="h-3 w-3 animate-spin" /> verifying on the judge…
    </span>
  );
}

function Report({ report }: { report: CpBuildReport }) {
  const errors = lines(report.errors);
  const warnings = lines(report.warnings);
  // A hole in the list (null, a bare string) is skipped, not dereferenced.
  const solutions = (Array.isArray(report.solutions) ? report.solutions : []).filter(
    (s) => Boolean(s) && typeof s === "object",
  );
  return (
    <div className="mt-2 rounded-lg border border-slate-200 bg-white p-3 text-xs">
      {errors.length > 0 && (
        <ul className="mb-2 space-y-1">
          {errors.map((e, i) => (
            <li key={i} className="flex gap-1.5 text-red-700">
              <XCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              {e}
            </li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && (
        <ul className="mb-2 space-y-1">
          {warnings.map((w, i) => (
            <li key={i} className="flex gap-1.5 text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}
      <p className="mb-2 text-slate-500">
        {report.tests ?? 0} tests validated
        {report.answers_generated ? ` · ${report.answers_generated} answers generated from the main solution` : ""}
        {typeof report.duration_s === "number" && report.duration_s ? ` · ${report.duration_s.toFixed(1)} s` : ""}
      </p>
      {solutions.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="text-slate-400">
              <tr>
                <th className="py-1 pr-3 font-normal">Solution</th>
                <th className="py-1 pr-3 font-normal">Tag</th>
                <th className="py-1 pr-3 font-normal">Language</th>
                <th className="py-1 pr-3 font-normal">Verdict</th>
                <th className="py-1 pr-3 font-normal">Time</th>
                <th className="py-1 font-normal">Memory</th>
              </tr>
            </thead>
            <tbody>
              {solutions.map((s, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-1 pr-3 font-mono">{s.name}</td>
                  <td className="py-1 pr-3">{s.tag}</td>
                  <td className="py-1 pr-3">{s.language}</td>
                  <td className="py-1 pr-3">
                    <span
                      className={
                        s.ok === false
                          ? "font-medium text-red-700"
                          : s.ok
                            ? "font-medium text-emerald-700"
                            : "text-slate-500"
                      }
                    >
                      {s.verdict || s.note || "not run"}
                      {s.failed_test ? ` on test ${s.failed_test}` : ""}
                      {s.max_score ? ` · ${s.score}/${s.max_score}` : ""}
                    </span>
                    {s.ok === false && lines(s.expected).length > 0 && (
                      <span className="text-slate-400"> (expected {lines(s.expected).join(" or ")})</span>
                    )}
                  </td>
                  <td className="py-1 pr-3 tabular-nums">{s.max_time_ms ?? 0} ms</td>
                  <td className="py-1 tabular-nums">
                    {Math.round((s.max_memory_kb ?? 0) / 1024)} MB
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
