"use client";

import { useMemo, useState } from "react";
import { useApiQuery } from "@/lib/client/useApiQuery";
import { readSitting } from "@/lib/invigilation-incidents";
import { stripParts } from "@/lib/invigilation-photos";
import { elapsedLabel } from "@/lib/invigilation-timeline";
import { PictureViewer } from "./PictureViewer";
import { SittingRecord } from "./SittingRecord";

/**
 * Did the same person sit the whole paper?
 *
 * Entry and exit alone cannot answer that: a stand-in only has to be absent
 * for the two moments that get photographed. The proctor takes a frame every
 * two minutes instead, and this is where a human reads them.
 *
 * The design follows from the task. The frames are laid out as one
 * horizontal strip per contest, in capture order, at a size where faces are
 * comparable side by side — because the judgement is a comparison, not a
 * lookup, and the eye makes it in a single sweep rather than by opening
 * seven dialogs. Elapsed time is printed under each frame rather than the
 * wall clock, since "01:30 into the paper" is what a reader is reasoning
 * about.
 *
 * A gap in the timer is drawn, not omitted. A strip that silently closed up
 * would hide that for some time nobody could look.
 */

export type SessionPhoto = {
  uid: string;
  kind: string;
  sequence: number;
  captured_at: string;
  available: boolean;
};

export type ContestInvigilation = {
  contest_uid: string;
  contest_title: string;
  starts_at: string | null;
  session_uid: string | null;
  session_status: string;
  started_at: string | null;
  ended_at: string | null;
  violation_count: number;
  photos: SessionPhoto[];
  flags?: InvigilationFlag[];
  /** Checks that could not run. Only from an API that sends them. */
  checks?: InvigilationFlag[];
  incidents?: StudentIncident[];
};

/** A help request, written by the candidate or filed by the app itself. */
export type StudentIncident = {
  uid: string;
  category: string;
  message: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
};

/** One entry of the exam app. Never a verdict: `SittingRecord` puts it into
 *  words, and the picture is what settles it. */
export type InvigilationFlag = {
  uid: string;
  kind: string;
  detail: string;
  created_at: string;
  has_image: boolean;
  /** Only from an API that sends them. */
  severity?: string;
  occurred_at?: string | null;
};

function Frame({
  contestUid,
  sessionUid,
  photo,
  firstAt,
  onOpen,
}: {
  contestUid: string;
  sessionUid: string;
  photo: SessionPhoto;
  firstAt: string | null;
  onOpen: () => void;
}) {
  const label = photoLabel(photo, firstAt);

  return (
    <figure className="shrink-0">
      {photo.available ? (
        <button
          type="button"
          onClick={onOpen}
          title={`${label} · ${new Date(photo.captured_at).toLocaleTimeString()}`}
          className="block h-24 w-24 overflow-hidden rounded-lg ring-1 ring-slate-200 transition hover:ring-2 hover:ring-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoSrc(contestUid, sessionUid, photo.sequence)}
            alt={`Candidate at ${label}`}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </button>
      ) : (
        <div
          title="This frame was captured but the image is no longer stored."
          className="flex h-24 w-24 items-center justify-center rounded-lg border border-dashed border-slate-300 px-2 text-center text-[10px] leading-tight text-slate-400"
        >
          image gone
        </div>
      )}
      <figcaption className="mt-1 text-center text-[11px] tabular-nums text-slate-500">
        {label}
      </figcaption>
    </figure>
  );
}

const photoSrc = (contestUid: string, sessionUid: string, sequence: number) =>
  `/api/org/contests/${encodeURIComponent(contestUid)}/invigilation/photo/${encodeURIComponent(sessionUid)}/${sequence}`;

function photoLabel(photo: SessionPhoto, firstAt: string | null) {
  return photo.kind === "entry"
    ? "Arrived"
    : photo.kind === "exit"
      ? "Left"
      : elapsedLabel(firstAt, photo.captured_at);
}

/** A hole in the strip, or a time in which the exam was not open. */
function Hole({ minutes, away }: { minutes: number; away?: "closed" | "silent" }) {
  const title = !away
    ? `No frame was captured for ${minutes} minutes.`
    : away === "closed"
      ? `The exam was not open for ${minutes} minutes.`
      : `The app reported nothing for ${minutes} minutes, until the exam was opened again.`;
  return (
    <div
      title={title}
      className={`flex h-24 w-20 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed px-2 text-center ${
        away
          ? "border-slate-300 bg-slate-50 text-slate-600"
          : "border-amber-300 bg-amber-50 text-amber-800"
      }`}
    >
      <span className="text-xs font-medium tabular-nums">{minutes}m</span>
      <span className="text-[10px] leading-tight">
        {!away ? "no frame" : away === "closed" ? "not in the exam" : "no report"}
      </span>
    </div>
  );
}

function Sitting({
  studentUid,
  row,
  onOpen,
}: {
  studentUid: string;
  row: ContestInvigilation;
  onOpen: (photoUid: string) => void;
}) {
  const reading = useMemo(() => readSitting(row, Date.now()), [row]);
  const holes = [
    ...reading.photoGaps.map((gap) => ({ ...gap, away: undefined })),
    ...reading.away.map((time) => ({
      ...time,
      away: time.closed ? ("closed" as const) : ("silent" as const),
    })),
  ].sort((a, b) => a.from - b.from);
  // One zero for everything on the page, so a photo and an entry of the
  // same minute carry the same label.
  const first = row.started_at ?? row.photos[0]?.captured_at ?? null;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-sm font-medium text-slate-900">{row.contest_title}</h3>
        {row.photos.length > 0 && (
          <span className="text-xs tabular-nums text-slate-400">
            {row.photos.length} {row.photos.length === 1 ? "photo" : "photos"}
          </span>
        )}
      </div>

      <SittingRecord studentUid={studentUid} sitting={row} reading={reading} />

      {row.photos.length === 0 ? (
        /* Said plainly rather than left blank: a sitting with no
           photographs is itself worth seeing, and an empty row would
           read as "nothing to report". */
        <p className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-sm text-slate-500">
          {row.session_uid
            ? "They sat this contest, but no photographs were captured."
            : "They never started this contest."}
        </p>
      ) : (
        <div className="flex items-start gap-3 overflow-x-auto pb-2">
          {stripParts(row.photos, holes).map(({ photo, hole }) =>
            photo ? (
              <Frame
                key={photo.uid}
                contestUid={row.contest_uid}
                sessionUid={row.session_uid ?? ""}
                photo={photo}
                firstAt={first}
                onOpen={() => onOpen(photo.uid)}
              />
            ) : (
              <Hole
                key={`${hole.away ?? "gap"}-${hole.from}`}
                minutes={hole.minutes}
                away={hole.away}
              />
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** By time: a visit after the app was closed can carry the lower numbers. */
const inOrder = (row: ContestInvigilation): ContestInvigilation => ({
  ...row,
  photos: [...row.photos].sort(
    (a, b) => Date.parse(a.captured_at) - Date.parse(b.captured_at),
  ),
});

export function InvigilationTimeline({ studentUid }: { studentUid: string }) {
  const [open, setOpen] = useState<{ contest: string; photo: string } | null>(
    null,
  );

  const {
    data: rows,
    error,
    refreshing,
  } = useApiQuery<ContestInvigilation[]>(`invigilation:${studentUid}`, async () => {
    const res = await fetch(
      `/api/org/students/${encodeURIComponent(studentUid)}/invigilation`,
      { cache: "no-store" },
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error ?? "Could not load invigilation photos.");
    return (data as ContestInvigilation[]).map(inOrder);
  });

  if (error && rows === null)
    return <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{error}</p>;
  if (rows === null)
    return (
      <div className="space-y-3" aria-busy="true">
        <span className="sr-only">Loading invigilation photos</span>
        <div className="h-4 w-48 animate-pulse rounded bg-slate-200" />
        <div className="flex gap-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 w-20 shrink-0 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      </div>
    );
  if (rows.length === 0)
    return (
      <p className="rounded-xl border border-dashed border-slate-300 px-6 py-8 text-center text-sm text-slate-500">
        This student has not been added to a contest yet.
      </p>
    );

  const openRow = open ? rows.find((r) => r.contest_uid === open.contest) : undefined;
  const openPhotos = (openRow?.photos ?? []).filter((photo) => photo.available);
  const openIndex = openPhotos.findIndex((photo) => photo.uid === open?.photo);
  const zero = openRow?.started_at ?? openRow?.photos[0]?.captured_at ?? null;
  const openPictures = openPhotos.map((photo) => ({
    src: photoSrc(openRow!.contest_uid, openRow!.session_uid ?? "", photo.sequence),
    label:
      photo.kind === "entry" || photo.kind === "exit"
        ? photoLabel(photo, zero)
        : `${photoLabel(photo, zero)} into the paper`,
    time: new Date(photo.captured_at).toLocaleString(),
  }));

  return (
    <div className="space-y-5">
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Could not refresh this record, so it may be out of date: {error}
        </p>
      )}
      {rows.map((row) => (
        <Sitting
          key={row.contest_uid}
          studentUid={studentUid}
          row={row}
          onOpen={(photo) => setOpen({ contest: row.contest_uid, photo })}
        />
      ))}

      {/* Only photos that are still stored: a hole in the strip is drawn there. */}
      <PictureViewer
        pictures={openPictures}
        index={openIndex < 0 ? null : openIndex}
        onClose={() => setOpen(null)}
        onMove={(next) => open && setOpen({ ...open, photo: openPhotos[next].uid })}
      />
    </div>
  );
}
