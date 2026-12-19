"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { AccessLogo } from "@/components/AccessLogo";
import {
  PRESENTATION_LIMIT,
  presentationColumns,
  presentationRoom,
  presentationRows,
  type PresentationSourceRow,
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

/** Beyond this the dots stop reading as people; the counts still show. */
const MAX_DOTS = 60;

/**
 * The top ten, for the projector. Renders what the panel already loaded and
 * makes no requests, so it moves with the panel's own polling.
 */
export function LeaderboardPresent({
  rows,
  entered,
  entryLoaded,
  people,
  scoringMode,
  frozen,
  updatedAt,
  stale,
  contestTitle,
  onClose,
}: {
  rows: readonly PresentationSourceRow[];
  entered: Set<string>;
  entryLoaded: boolean;
  people: ReadonlyMap<string, { college?: string }>;
  scoringMode?: string;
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

  const columns = presentationColumns(scoringMode);
  const shown = presentationRows(
    rows,
    entered,
    people,
    scoringMode,
    entryLoaded,
  );
  const openPlaces = Array.from(
    { length: PRESENTATION_LIMIT - shown.length },
    (_, i) => shown.length + i,
  );
  const room = presentationRoom(rows, entered, entryLoaded);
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
            {room.started <= MAX_DOTS && (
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
              {room.started} started · {room.attempts}{" "}
              {room.attempts === 1 ? "attempt" : "attempts"}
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
        <table className={styles.table}>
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
          <tbody>
            {shown.map((row, index) => (
              <tr
                key={row.uid}
                data-present-row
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
                    {value}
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
                    First solve takes this place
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

      {!frozen && updatedTime && (
        <p data-present-updated className={styles.updated}>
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
