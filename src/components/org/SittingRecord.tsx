"use client";

import { useState } from "react";
import {
  STATE_LABEL,
  type CheckState,
  type IncidentRow,
  type Reading,
} from "@/lib/invigilation-incidents";
import { elapsedLabel } from "@/lib/invigilation-timeline";
import { LEVEL_LABEL, type Level } from "@/lib/invigilation-words";
import type { ContestInvigilation } from "./InvigilationTimeline";
import { PictureViewer } from "./PictureViewer";

/**
 * What the exam app recorded during one sitting, for a person to read.
 *
 * In the order a fair reader needs it: first what we were able to look at at
 * all, then the few things worth reading with their pictures, what we do not
 * know and the honest reasons, and last, folded, everything ordinary. Nothing
 * here decides anything and nothing is added up.
 */

const LEVEL_STYLE: Record<Level, string> = {
  first: "bg-amber-400 text-slate-950",
  look: "border border-amber-500 bg-white text-amber-900",
  note: "bg-slate-100 text-slate-700",
  setup: "bg-slate-100 text-slate-700",
  blind: "border border-dashed border-slate-400 bg-white text-slate-700",
};
const STATE_STYLE: Record<CheckState, string> = {
  seen: LEVEL_STYLE.look,
  nothing: LEVEL_STYLE.note,
  blind: LEVEL_STYLE.blind,
};
const pill =
  "inline-flex shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium";

const clock = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const sentence = (text: string) =>
  text.charAt(0).toUpperCase() +
  text.slice(1) +
  (/[.!?]$/.test(text) ? "" : ".");

/** The same zero as the photo strip, so both carry the same labels. */
const zeroOf = (sitting: ContestInvigilation) =>
  sitting.started_at ?? sitting.photos[0]?.captured_at ?? null;

/** "0:41 to 0:45" from the start of the exam, with the clock time beside it. */
function When({
  startedAt,
  from,
  to,
}: {
  startedAt: string | null;
  from: number;
  to: number | null;
}) {
  const into = (at: number) =>
    elapsedLabel(startedAt, new Date(at).toISOString());
  const range = (label: (at: number) => string) =>
    to === null || label(from) === label(to)
      ? label(from)
      : `${label(from)} to ${label(to)}`;
  const elapsed = startedAt ? range(into) : "";
  return (
    <span className="tabular-nums">
      {elapsed && (
        <>
          <span className="sr-only">Hours and minutes into the exam: </span>
          <span className="font-medium text-slate-700">{elapsed}</span>{" "}
        </>
      )}
      <span className="text-slate-500">
        {elapsed ? `(${range(clock)})` : range(clock)}
      </span>
    </span>
  );
}

function Pictures({
  row,
  studentUid,
  startedAt,
}: {
  row: IncidentRow;
  studentUid: string;
  startedAt: string | null;
}) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const count = row.pictures.length;
  if (count === 0) return null;
  const shown =
    all || count <= 2 ? row.pictures : [row.pictures[0], row.pictures[count - 1]];
  const label = (picture: IncidentRow["pictures"][number]) =>
    `${row.title}, picture at ${elapsedLabel(startedAt, new Date(picture.at).toISOString()) || clock(picture.at)}`;
  const src = (picture: IncidentRow["pictures"][number]) =>
    `/api/org/students/${encodeURIComponent(studentUid)}/invigilation/flag/${encodeURIComponent(picture.uid)}`;
  return (
    <div className="mt-3">
      <ul
        aria-label={`Pictures: ${row.title}`}
        className="relative flex items-start gap-3 overflow-x-auto pb-1"
      >
        {shown.map((picture) => {
          const at = elapsedLabel(startedAt, new Date(picture.at).toISOString());
          return (
            <li key={picture.uid} className="w-60 shrink-0 p-0.5">
              <button
                type="button"
                title="Enlarge"
                onClick={() => setOpen(row.pictures.indexOf(picture))}
                className="block w-full cursor-zoom-in rounded-lg ring-1 ring-slate-300 hover:ring-2 hover:ring-slate-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900"
              >
                <span className="sr-only">Enlarge: </span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src(picture)}
                  alt={label(picture)}
                  loading="lazy"
                  className="h-44 w-full rounded-lg bg-slate-100 object-contain"
                />
              </button>
              <span className="mt-1 block text-center text-xs tabular-nums text-slate-500">
                {at || clock(picture.at)}
              </span>
            </li>
          );
        })}
      </ul>
      {count > 2 && (
        <button
          type="button"
          onClick={() => setAll((value) => !value)}
          className="mt-1 min-h-11 rounded-lg px-1 text-xs font-medium text-slate-700 underline underline-offset-2 hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900 xl:min-h-8"
        >
          {all ? "Show the first and the last only" : `Show all ${count} pictures`}
        </button>
      )}
      <PictureViewer
        pictures={row.pictures.map((picture) => ({
          src: src(picture),
          label: label(picture),
          time: new Date(picture.at).toLocaleString(),
        }))}
        index={open}
        onMove={setOpen}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}

function IncidentCard({
  row,
  studentUid,
  startedAt,
}: {
  row: IncidentRow;
  studentUid: string;
  startedAt: string | null;
}) {
  return (
    <li
      data-level={row.level}
      className={`min-w-0 rounded-xl border bg-white p-4 ${row.level === "first" ? "border-amber-500" : "border-slate-200"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 flex-1 basis-56 text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
          {row.title}
        </p>
        <span className={`${pill} ${LEVEL_STYLE[row.level]}`}>
          {LEVEL_LABEL[row.level]}
        </span>
      </div>
      <p className="mt-1 text-xs">
        <When startedAt={startedAt} from={row.start} to={row.end} />
      </p>
      {row.extra && <p className="mt-2 text-sm text-slate-700">{row.extra}</p>}
      <dl className="mt-3 grid gap-x-3 gap-y-1 text-sm text-slate-700 sm:grid-cols-[8.5rem_1fr]">
        {(
          [
            ["We do not know", row.unknown],
            ["Honest reasons", row.honest],
            ["What to do", row.todo],
          ] as const
        ).map(
          ([label, text]) =>
            text && (
              <div key={label} className="contents">
                <dt className="text-xs font-medium text-slate-500 sm:pt-0.5">
                  {label}
                </dt>
                <dd className="mb-1 sm:mb-0">
                  {sentence(text)}
                </dd>
              </div>
            ),
        )}
      </dl>
      <Pictures row={row} studentUid={studentUid} startedAt={startedAt} />
      <Wrote row={row} />
    </li>
  );
}

const SENTENCES = 20;

/** The app's own words, for support. Plain text, whatever it contains. */
function Wrote({ row }: { row: IncidentRow }) {
  const [all, setAll] = useState(false);
  const count = row.wrote.length;
  if (count === 0) return null;
  return (
    <details className="mt-2 text-xs text-slate-500">
      <summary className="min-h-11 cursor-pointer py-3 hover:text-slate-900 xl:min-h-0 xl:py-1">
        What the app wrote, {row.entries}{" "}
        {row.entries === 1 ? "entry" : "entries"}
      </summary>
      <ul className="space-y-0.5 pl-4">
        {(all ? row.wrote : row.wrote.slice(0, SENTENCES)).map((text) => (
          <li key={text} className="[overflow-wrap:anywhere]">
            {text}
          </li>
        ))}
      </ul>
      {count > SENTENCES && !all && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="min-h-11 rounded-lg px-4 font-medium text-slate-700 underline underline-offset-2 hover:text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900 xl:min-h-8"
        >
          Show all {count} sentences
        </button>
      )}
    </details>
  );
}

function Fold({
  label,
  hint,
  rows,
  studentUid,
  startedAt,
}: {
  label: string;
  hint: string;
  rows: IncidentRow[];
  studentUid: string;
  startedAt: string | null;
}) {
  if (rows.length === 0) return null;
  return (
    <details className="rounded-xl border border-slate-200 bg-white">
      <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900 xl:min-h-0 xl:py-2.5">
        {label}, {rows.length}{" "}
        <span className="font-normal text-slate-500">{hint}</span>
      </summary>
      <ul className="divide-y divide-slate-100 border-t border-slate-100 px-4">
        {rows.map((row) => (
          <li key={row.id} className="py-2.5">
            <p className="text-sm text-slate-800 [overflow-wrap:anywhere]">
              {row.title}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              <When startedAt={startedAt} from={row.start} to={row.end} />
              {" · "}
              {row.honest}
            </p>
            {row.extra && (
              <p className="mt-0.5 text-xs text-slate-700">{row.extra}</p>
            )}
            <Pictures row={row} studentUid={studentUid} startedAt={startedAt} />
            <Wrote row={row} />
          </li>
        ))}
      </ul>
    </details>
  );
}

const NO_COVERAGE: Record<NonNullable<Reading["noCoverage"]>, string> = {
  server:
    "The server does not pass on every report about checks that did not run, for example that the face or phone check did not start. Where nothing is listed, we do not know whether the check ran.",
  report:
    "The app's report on how long each check ran did not arrive. Where nothing is listed, we do not know whether the check ran.",
  app: "This version of the exam app does not report whether each check was running. Where nothing is listed, nothing was reported; that is not proof that nothing happened.",
};

function Checks({
  reading,
  sitting,
}: {
  reading: Reading;
  sitting: ContestInvigilation;
}) {
  const { checks, photoGaps, away, coverageReported, noCoverage, silentAfter } =
    reading;
  const startedAt = zeroOf(sitting);
  const photos = sitting.photos.length;
  // The strip shows what came of this check, so both are told on one line.
  const taking =
    checks.find((row) => row.check === "photos")?.gaps.filter((gap) => gap.from !== null) ?? [];
  const shown = checks.filter(
    (row) => row.check !== "photos" && (coverageReported || row.gaps.length > 0),
  );
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        What we could look at
      </h4>
      <ul className="mt-2 divide-y divide-slate-200/70 text-sm">
        <CheckLine
          label="Photos"
          state={photos === 0 || photoGaps.length > 0 ? "blind" : "nothing"}
          stateLabel={
            photos === 0
              ? "None arrived"
              : photoGaps.length > 0
                ? `${photoGaps.length} ${photoGaps.length === 1 ? "gap" : "gaps"}`
                : "No gaps"
          }
        >
          {photos === 0
            ? "We cannot tell from photos who sat here."
            : `${photos} arrived.`}
          {photoGaps.slice(0, 4).map((gap) => (
            <span key={gap.from} className="block">
              {gap.to === null ? "No photo since" : `No photo for ${gap.minutes} min:`}{" "}
              <When startedAt={startedAt} from={gap.from} to={gap.to} />
              {gap.reason && `: ${gap.reason}`}.
            </span>
          ))}
          {photoGaps.length > 4 && (
            <span className="block">
              And {photoGaps.length - 4} more gaps.
            </span>
          )}
          {!photoGaps.some((gap) => gap.reason) && (
            <GapLines gaps={taking} startedAt={startedAt} />
          )}
          {away.slice(0, 4).map((time) => (
            <span key={time.from} className="block">
              {time.to === null
                ? "The exam is not open, so no photo is due, since "
                : time.closed
                  ? "The exam was not open, so no photo was due: "
                  : "The app reported nothing until the exam was opened again: "}
              <When startedAt={startedAt} from={time.from} to={time.to} />.
            </span>
          ))}
          {away.length > 4 && (
            <span className="block">And {away.length - 4} more such times.</span>
          )}
        </CheckLine>
        {shown.map((row) => (
          <CheckLine key={row.check} label={row.label} state={row.state}>
            <GapLines
              gaps={row.gaps}
              startedAt={startedAt}
              seen={row.state === "seen"}
            />
            {row.ran !== null &&
              row.of !== null &&
              row.ran < row.of &&
              // "Does not allow it" already says all of it.
              (row.gaps.length === 0 || row.gaps.some((gap) => gap.from !== null)) &&
              `It ran for ${Math.floor((100 * row.ran) / row.of)}% of the exam.`}
          </CheckLine>
        ))}
      </ul>
      {noCoverage && (
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          {NO_COVERAGE[noCoverage]}
        </p>
      )}
      {silentAfter !== null && (
        <p className="mt-2 text-xs leading-relaxed text-slate-700">
          The app&apos;s last report never arrived. What happened after{" "}
          <When startedAt={startedAt} from={silentAfter} to={null} /> is not
          known.
        </p>
      )}
    </div>
  );
}

/** When and why a check could not look. */
function GapLines({
  gaps,
  startedAt,
  seen = false,
}: {
  gaps: Reading["checks"][number]["gaps"];
  startedAt: string | null;
  seen?: boolean;
}) {
  return (
    <>
      {gaps.slice(0, 4).map((gap, index) => (
        <span key={index} className="block">
          {seen && !gap.one && "Could not look all the time: "}
          {gap.from !== null && (
            <>
              {gap.to === null && !gap.one && "from "}
              <When startedAt={startedAt} from={gap.from} to={gap.to} />
              {gap.to === null && !gap.one && " on"}
              {": "}
            </>
          )}
          {gap.from === null && !seen ? sentence(gap.reason) : `${gap.reason}.`}
        </span>
      ))}
      {gaps.length > 4 && (
        <span className="block">And {gaps.length - 4} more times.</span>
      )}
    </>
  );
}

function CheckLine({
  label,
  state,
  stateLabel,
  children,
}: {
  label: string;
  state: CheckState;
  stateLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <li className="grid gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0 sm:grid-cols-[13rem_7.5rem_1fr]">
      <span className="font-medium text-slate-800">{label}</span>
      <span>
        <span className={`${pill} ${STATE_STYLE[state]}`}>
          {stateLabel ?? STATE_LABEL[state]}
        </span>
      </span>
      <span className="min-w-0 text-xs leading-relaxed text-slate-600">
        {children}
      </span>
    </li>
  );
}

export function SittingRecord({
  studentUid,
  sitting,
  reading,
}: {
  studentUid: string;
  sitting: ContestInvigilation;
  reading: Reading;
}) {
  const { toRead, notes, setup, blind, help } = reading;
  const startedAt = zeroOf(sitting);
  const late = [...toRead, ...notes].some((row) => !row.ownTime);
  if (!sitting.session_uid && help.length === 0) return null;
  return (
    <div className="mb-4 space-y-3">
      {sitting.session_uid && <Checks reading={reading} sitting={sitting} />}

      {help.length > 0 && (
        /* What the candidate said, next to what the camera saw. A reviewer
           looking at a gap in the strip needs to know the person reported
           their camera dying at that exact minute, or they will read an
           equipment failure as an absence. */
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            What the candidate wrote
          </h4>
          <ul className="mt-1 divide-y divide-slate-100">
            {help.map((item) => (
              <li key={item.uid} className="py-2 text-sm">
                <p className="text-slate-900 [overflow-wrap:anywhere]">
                  {item.message || item.category.replace(/_/g, " ")}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  <When
                    startedAt={startedAt}
                    from={Date.parse(item.created_at)}
                    to={null}
                  />
                  {" · "}
                  {item.category.replace(/_/g, " ")}
                  {item.resolved_at && " · resolved"}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {toRead.length > 0 ? (
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            Worth reading, {toRead.length}
          </h4>
          <p className="mb-2 mt-0.5 text-xs leading-relaxed text-slate-500">
            A flag alone is not enough. These are hints from the
            candidate&apos;s computer, not proof.
            {late &&
              " Times are when an entry reached the server, so they can be late."}
          </p>
          <ul className="space-y-2">
            {toRead.map((row) => (
              <IncidentCard
                key={row.id}
                row={row}
                studentUid={studentUid}
                startedAt={startedAt}
              />
            ))}
          </ul>
        </div>
      ) : (
        sitting.session_uid && (
          <p className="text-sm text-slate-600">
            Nothing worth reading was reported.
          </p>
        )
      )}
      <Fold
        label="Notes"
        hint="ordinary things, for context"
        rows={notes}
        studentUid={studentUid}
        startedAt={startedAt}
      />
      <Fold
        label="Setup"
        hint="written once on every computer"
        rows={setup}
        studentUid={studentUid}
        startedAt={startedAt}
      />
      <Fold
        label="Checks that could not look"
        hint="what the app wrote about them"
        rows={blind}
        studentUid={studentUid}
        startedAt={startedAt}
      />
    </div>
  );
}
