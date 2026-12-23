"use client";

import { penaltyProblem } from "@/lib/client/contestSettings.ts";
import { CP_LANGUAGES, SCORING_MODES, type ScoringMode } from "@/lib/orgTypes";

export type ContestFormat = {
  scoring_mode: ScoringMode;
  penalty_minutes: number;
  /** Empty means the platform default set (all of them). */
  languages: string[];
};

export const DEFAULT_FORMAT: ContestFormat = {
  scoring_mode: "ams",
  penalty_minutes: 20,
  languages: [],
};

/** Format, penalty and languages, shared by the create form and settings.
 *
 * The three formats are cards rather than a select because the choice
 * changes what the leaderboard means, and each needs its one-line
 * explanation in view while choosing.
 */
export function ContestFormatFields({
  value,
  onChange,
  idPrefix,
}: {
  value: ContestFormat;
  onChange: (next: ContestFormat) => void;
  idPrefix: string;
}) {
  const allSelected = value.languages.length === 0;
  const selected = allSelected ? CP_LANGUAGES.map((l) => l.id) : value.languages;

  function toggle(id: string) {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    if (next.length === 0) return; // at least one language
    // Keep the canonical order, and store "all" as the empty default so a
    // language added to the platform later is offered automatically.
    const ordered = CP_LANGUAGES.map((l) => l.id).filter((x) => next.includes(x));
    onChange({ ...value, languages: ordered.length === CP_LANGUAGES.length ? [] : ordered });
  }

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="block text-sm font-medium text-slate-700">Format</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-3">
          {SCORING_MODES.map((m) => {
            const active = value.scoring_mode === m.id;
            return (
              <label
                key={m.id}
                htmlFor={`${idPrefix}-mode-${m.id}`}
                className={`cursor-pointer rounded-lg border p-3 text-sm transition ${
                  active
                    ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                    : "border-slate-200 hover:border-slate-400"
                }`}
              >
                <input
                  id={`${idPrefix}-mode-${m.id}`}
                  type="radio"
                  name={`${idPrefix}-mode`}
                  value={m.id}
                  checked={active}
                  onChange={() => onChange({ ...value, scoring_mode: m.id })}
                  className="sr-only"
                />
                <span className="font-medium text-slate-900">{m.name}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{m.blurb}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {value.scoring_mode === "icpc" && (
        <div className="max-w-xs">
          <label htmlFor={`${idPrefix}-penalty`} className="block text-sm font-medium text-slate-700">
            Penalty per wrong attempt (minutes)
          </label>
          <input
            id={`${idPrefix}-penalty`}
            type="number"
            min={0}
            max={240}
            value={value.penalty_minutes}
            onChange={(e) =>
              onChange({ ...value, penalty_minutes: Math.max(0, Number(e.target.value) || 0) })
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          />
          {penaltyProblem(value.penalty_minutes) && (
            <p role="alert" className="mt-1 text-xs text-red-600">
              {penaltyProblem(value.penalty_minutes)}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500">
            ICPC rounds use 20. Compile errors never count.
          </p>
        </div>
      )}

      <fieldset>
        <legend className="block text-sm font-medium text-slate-700">Languages</legend>
        <p className="text-xs text-slate-500">
          For Polygon problems. Time limits scale per language automatically, and candidates see
          the limit for the language they pick. .cxxpkg problems are always C++.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {CP_LANGUAGES.map((l) => {
            const on = selected.includes(l.id);
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => toggle(l.id)}
                aria-pressed={on}
                title={l.note}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  on
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-300 text-slate-600 hover:border-slate-500"
                }`}
              >
                {l.name}
                {l.note && <span className={on ? "text-slate-300" : "text-slate-400"}> · {l.note}</span>}
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
