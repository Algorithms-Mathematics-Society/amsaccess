"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { AccessLogo } from "@/components/AccessLogo";
import {
  PRESENTATION_LIMIT,
  presentationBasis,
  presentationColumns,
  presentationRoom,
  presentationRows,
  presentationText,
  type LastRank,
  type PresentationSourceRow,
  type PresentationValue,
} from "@/lib/client/leaderboardPresentation.ts";
import { presentationPartner } from "@/lib/client/presentationPartner.ts";
import { useBodyScrollLock } from "@/lib/client/useBodyScrollLock";
import styles from "./LeaderboardPresent.module.css";

/** Focus returns here when the presentation closes. */
export const PRESENT_BUTTON_ID = "leaderboard-present-button";

/**
 * Best effort, and it has to be called from the click itself: browsers refuse
 * fullscreen outside a user gesture. A refusal still leaves the overlay
 * filling the window.
 */
export function requestPresentationFullscreen() {
  try {
    void document.documentElement.requestFullscreen?.()?.catch(() => {});
  } catch {
    // Not supported here.
  }
}

function leaveFullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => {});
  }
}

const calm = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Rows glide to a new place instead of jumping, and a row that climbed is lit
 * gold on the way. Moves are counted in places, not pixels, so resizing the
 * projector between two reads never looks like a change of rank.
 */
function useRowMotion(order: string[]) {
  const body = useRef<HTMLTableSectionElement>(null);
  const previous = useRef<Map<string, number> | null>(null);
  const key = order.join(" ");
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = new Map(order.map((uid, i) => [uid, i]));
    if (!before || !body.current || calm()) return;
    for (const row of body.current.querySelectorAll<HTMLElement>("[data-uid]")) {
      const now = previous.current.get(row.dataset.uid ?? "") ?? 0;
      // Someone new to the board rises in from just below it.
      const was = before.get(row.dataset.uid ?? "") ?? PRESENTATION_LIMIT;
      if (was === now) continue;
      const climbed = was > now;
      row.style.position = "relative";
      row.style.zIndex = climbed ? "1" : "0";
      row.animate(
        [
          { transform: `translateY(${(was - now) * row.offsetHeight}px)` },
          { transform: "none" },
        ],
        { duration: 900, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
      if (climbed)
        row.animate(
          [
            { backgroundColor: "rgb(246 234 205)" },
            { backgroundColor: "rgb(246 234 205)", offset: 0.5 },
            { backgroundColor: "rgb(246 234 205 / 0%)" },
          ],
          { duration: 3200, easing: "ease-out" },
        );
    }
    // `order` is rebuilt on every render; `key` is the same list by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return body;
}

/** A speedup that counts to its new value. Everything else just changes. */
function Value({ value }: { value: PresentationValue }) {
  const target = typeof value === "object" ? value.speedup : null;
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (target === null || start === null || start === target || calm()) {
      from.current = target;
      setShown(target);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min((now - began) / 900, 1);
      from.current = t === 1 ? target : start + (target - start) * (1 - (1 - t) ** 3);
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return <>{presentationText(target === null ? value : { speedup: shown ?? target })}</>;
}

/** Beyond this the dots stop reading as people; the counts still show. */
const MAX_DOTS = 60;

/**
 * The top ten, for the projector. Renders what the panel already loaded and
 * makes no requests, so it moves with the panel's own polling.
 */
export function LeaderboardPresent({
  rows,
  lastRank,
  roomRows = rows,
  submissions,
  entered,
  entryLoaded,
  entryComplete = true,
  people,
  scoringMode,
  problemLabels,
  frozen,
  updatedAt,
  stale,
  contestTitle,
  onClose,
}: {
  rows: readonly PresentationSourceRow[];
  /** Set when `rows` is only the top of the board. */
  lastRank?: LastRank;
  /** Everybody, for the head count, when `rows` is only the top. */
  roomRows?: readonly PresentationSourceRow[];
  /** Shown instead of attempts, which only the whole board can add up.
   *  Null while it is not known. */
  submissions?: number | null;
  entered: Set<string>;
  entryLoaded: boolean;
  /** False when the session list was cut short, so no head count is known. */
  entryComplete?: boolean;
  people: ReadonlyMap<string, { college?: string }>;
  scoringMode?: string;
  /** In contest order. A benchmarking round gives each its own column. */
  problemLabels: readonly string[];
  /** Staff see through a freeze; the hall must not. */
  frozen: boolean;
  updatedAt: string;
  /** The last read failed, so these are older standings. */
  stale: boolean;
  contestTitle?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useBodyScrollLock(true);

  useEffect(() => {
    dialog.current?.focus();
    let wasFullscreen = document.fullscreenElement !== null;

    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        wasFullscreen = true;
      } else if (wasFullscreen) {
        // Browsers spend the Escape key on leaving fullscreen, so leaving it
        // is the signal to close: one press, not two.
        close.current();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
      } else if (event.key === "Tab") {
        // The close button is the only control in here.
        event.preventDefault();
        closeButton.current?.focus();
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("keydown", onKeyDown);
      leaveFullscreen();
      if (!wasFullscreen) {
        // Closed before the browser finished entering: leave once it does.
        document.addEventListener("fullscreenchange", leaveFullscreen, {
          once: true,
        });
        window.setTimeout(
          () =>
            document.removeEventListener("fullscreenchange", leaveFullscreen),
          1000,
        );
      }
      document.getElementById(PRESENT_BUTTON_ID)?.focus();
    };
  }, []);

  const bench = scoringMode === "bench";
  const columns = presentationColumns(scoringMode, problemLabels);
  const shown = presentationRows(
    rows,
    entered,
    people,
    scoringMode,
    entryLoaded,
    problemLabels,
    lastRank,
  );
  const body = useRowMotion(shown.map((row) => row.uid));
  const openPlaces = Array.from(
    { length: PRESENTATION_LIMIT - shown.length },
    (_, i) => shown.length + i,
  );
  const room = presentationRoom(roomRows, entered, entryLoaded);
  const basis = presentationBasis(
    rows,
    entered,
    scoringMode,
    entryLoaded,
    lastRank,
  );
  const work = submissions === undefined ? room.attempts : submissions;
  const workLabel =
    bench || submissions !== undefined
      ? work === 1 ? "submission" : "submissions"
      : work === 1 ? "attempt" : "attempts";
  const roomLabel = [
    entryComplete && `${room.started} started`,
    work !== null && `${work} ${workLabel}`,
  ]
    .filter(Boolean)
    .join(" \u00b7 ");
  const updated = new Date(updatedAt);
  const updatedTime = Number.isNaN(updated.getTime())
    ? null
    : updated.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const partner = presentationPartner(contestTitle);

  return createPortal(
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-present-title"
      data-testid="leaderboard-present"
      tabIndex={-1}
      className={styles.overlay}
    >
      <header className={styles.header}>
        <div className={styles.heading}>
          <AccessLogo title="AMS Access" className={styles.logo} />
          {contestTitle && <p className={styles.kicker}>{contestTitle}</p>}
          <h2 id="leaderboard-present-title" className={styles.title}>
            Live standings
          </h2>
        </div>
        {!frozen && room.started > 0 && (
          <div data-present-room className={styles.room}>
            {entryComplete && submissions === undefined && room.started <= MAX_DOTS && (
              <div
                aria-hidden="true"
                className={styles.dots}
                style={{
                  gridTemplateColumns: `repeat(${Math.max(10, Math.ceil(room.started / 3))}, auto)`,
                }}
              >
                {Array.from({ length: room.started }, (_, i) => (
                  <span
                    key={i}
                    data-dot={
                      i < room.scored
                        ? "scored"
                        : i < room.scored + room.tried
                          ? "tried"
                          : "started"
                    }
                  />
                ))}
              </div>
            )}
            <p className={styles.roomLabel}>
              {roomLabel}
            </p>
          </div>
        )}
        {partner && (
          <div data-present-partner className={styles.partner}>
            <p className={styles.partnerLabel}>{partner.label}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={partner.src}
              alt={partner.alt}
              width={partner.width}
              height={partner.height}
              className={styles.partnerLogo}
            />
          </div>
        )}
      </header>

      {frozen ? (
        <p className={styles.empty}>Standings are frozen.</p>
      ) : (
        <table className={`${styles.table} ${bench ? styles.bench : ""}`}>
          <colgroup>
            <col className={styles.rankCol} />
            <col />
            <col className={styles.collegeCol} />
            {columns.map((column) => (
              <col key={column.key} className={styles.valueCol} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Name</th>
              <th scope="col">College</th>
              {columns.map((column) => (
                <th key={column.key} scope="col" className={styles.value}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody ref={body}>
            {shown.map((row, index) => (
              <tr
                key={row.uid}
                data-present-row
                data-uid={row.uid}
                className={index === 0 ? styles.first : undefined}
              >
                <td data-present-rank className={styles.rank}>
                  {row.rank}
                </td>
                <td data-present-name className={styles.name}>
                  {row.name}
                </td>
                <td className={styles.college}>{row.college}</td>
                {row.values.map((value, i) => (
                  <td key={columns[i].key} className={styles.value}>
                    {typeof value === "string" ? (
                      <span className={styles.pending}>{value}</span>
                    ) : (
                      <Value value={value} />
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {openPlaces.map((place) => (
              <tr
                key={`open-${place}`}
                data-present-open
                className={`${styles.open} ${place === 0 ? styles.first : ""}`}
              >
                <td className={styles.rank}>
                  {String(place + 1).padStart(2, "0")}
                </td>
                {place === 0 ? (
                  <td colSpan={2} className={styles.invite}>
                    {bench
                      ? "First timed solution takes this place"
                      : "First solve takes this place"}
                  </td>
                ) : (
                  <>
                    <td>
                      <span
                        className={styles.bar}
                        style={{ width: `${[62, 48, 70, 55][place % 4]}%` }}
                      />
                    </td>
                    <td>
                      <span
                        className={styles.bar}
                        style={{ width: `${[40, 56, 46][place % 3]}%` }}
                      />
                    </td>
                  </>
                )}
                {columns.map((column) => (
                  <td key={column.key} className={styles.value}>
                    <span className={`${styles.bar} ${styles.valueBar}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!frozen && basis && (
        <p data-present-basis className={styles.basis}>
          {basis}
        </p>
      )}

      {!frozen && updatedTime && (
        <p data-present-updated className={styles.updated}>
          {bench && "Provisional · "}
          {stale ? "Not updating · last updated" : "Updated"} {updatedTime}
        </p>
      )}

      <button
        ref={closeButton}
        type="button"
        aria-label="Exit presentation"
        onClick={onClose}
        className={styles.close}
      >
        <X aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}
