"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConfirm } from "@/components/org/ConfirmDialog";
import {
  computers,
  DIALOG_FIELD,
  SeveralDialog,
  SMALL_BUTTON,
  type SeveralRow,
} from "@/components/org/SeveralDialog";
import {
  lengthNote,
  offeredLength,
  WaiverLengthField,
} from "@/components/org/WaiverLengthField";
import {
  camerasWaived,
  COMPUTER_NOT_KNOWN,
  minutesFor,
  waitingComputers,
  waiverBody,
  waiverCheck,
  withOwnGrants,
  type CameraReport,
  type WaiverLength,
} from "@/lib/client/cameraWaivers";
import { gateDoubts, type EntryGate } from "@/lib/client/entryGate";
import type { Override } from "@/lib/client/issuesInbox";
import type { SessionRow } from "@/lib/client/orgNotifications";
import { runSummary } from "@/lib/client/sendEach";
import type { useColleges } from "@/lib/client/useColleges";
import { postOnce, useSendEach } from "@/lib/client/useSendEach";
import type { WholeList } from "@/lib/client/wholeList";

const NOTE: Record<CameraReport, string> = {
  missing: "Reported no camera",
  trouble: "Has a camera that does not work yet",
  broken: "Reported that the camera does not work",
  unreported: "Nothing reported",
};
/** The API takes this many characters. */
const REASON_LENGTH = 2000;
const NAMES_SHOWN = 8;

/** Names, as many as can be read at one look. */
export function SomeNames({ names }: { names: string[] }) {
  return (
    <p>
      {names.slice(0, NAMES_SHOWN).join(", ")}
      {names.length > NAMES_SHOWN && ` and ${names.length - NAMES_SHOWN} more`}
    </p>
  );
}

/**
 * The camera waiver for many computers at once: a lab without webcams. One
 * request per computer, the same as "Waive…" sends for one.
 */
export function WaiveSeveral({
  base,
  sessions,
  room,
  gate,
  mostListed,
  colleges,
  endsAt,
  serverNow,
  readWaivers,
  onGranted,
  afterRun,
  open,
  onOpen,
}: {
  /** The invigilation address of this contest. */
  base: string;
  sessions: SessionRow[];
  /** How sure it is that `sessions` is everybody. */
  room: { loaded: boolean; error: string; cut: string };
  /** With the waivers this page gave itself. */
  gate: EntryGate;
  /** How many waivers the server lists at most, the newest first. */
  mostListed: () => number;
  colleges: ReturnType<typeof useColleges>;
  endsAt?: string;
  serverNow: () => number;
  readWaivers: () => Promise<WholeList<Override> | null>;
  onGranted: (grant: Override) => void;
  afterRun: () => Promise<unknown>;
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const [chosen, setChosen] = useState<WaiverLength>("contest-end");
  const [dialog, confirm] = useConfirm();
  const sending = useSendEach<SeveralRow>();
  const busy = sending.run?.busy ?? false;
  const { readiness, overrides } = gate;
  const { collegeOf } = colleges;
  const found = useMemo(
    () =>
      waitingComputers({
        sessions,
        reports: readiness.rows,
        grants: overrides.rows,
        now: serverNow(),
        collegeOf,
      }),
    [sessions, readiness.rows, overrides.rows, serverNow, collegeOf],
  );
  const rows = useMemo(
    () =>
      found.waiting.map(
        (row): SeveralRow => ({
          key: row.device,
          name: row.name,
          login: row.login,
          colleges: row.colleges,
          note: NOTE[row.camera],
          marked: row.camera === "missing",
        }),
      ),
    [found],
  );
  // Read when a computer's turn comes, which can be minutes after the press.
  const latest = useRef({ rows, own: overrides.rows });
  useEffect(() => {
    latest.current = { rows, own: overrides.rows };
  }, [rows, overrides.rows]);

  const now = serverNow();
  const length = offeredLength(chosen, endsAt, now);
  const grant = useCallback(
    async (picked: SeveralRow[]) => {
      const why = reason.trim();
      const broken = picked.filter((row) => row.note === NOTE.broken).length;
      const others = picked.filter((row) => !row.marked).length - broken;
      const ok = await confirm({
        title: `Waive the camera for ${computers(picked.length)}?`,
        body: (
          <>
            <p>
              These students take the exam without a camera and without an entry
              photo. Somebody has to watch them in the room.
            </p>
            {broken + others > 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                {broken > 0 &&
                  `${computers(broken)} reported that the camera does not work: it may be missing, not allowed or in use. `}
                {others > 0 &&
                  `${computers(others)} did not report a missing camera. `}
                Go back and untick whoever has a webcam.
              </p>
            )}
            <SomeNames names={picked.map((row) => row.name)} />
            <p>
              Reason: {why}
              <br />
              {lengthNote(length, endsAt, serverNow())}
            </p>
            {overrides.rows.length + picked.length > mostListed() && (
              <p>
                That makes more than {mostListed()} waivers in this contest.
                Once this page is loaded again, only the newest {mostListed()}{" "}
                can be revoked. The others end by themselves.
              </p>
            )}
          </>
        ),
        confirmLabel: `Waive for ${computers(picked.length)}`,
        cancelLabel: "Go back",
      });
      if (!ok) return false;
      sending.start(picked, {
        check: waiverCheck(readWaivers, (listed) => {
          const at = serverNow();
          const devices = camerasWaived(
            withOwnGrants(listed, latest.current.own, at),
            at,
          );
          return (row) => (devices.has(row.key) ? "done" : "open");
        }),
        stillNeeded: (row) => {
          const { rows: waiting, own } = latest.current;
          if (camerasWaived(own, serverNow()).has(row.key))
            return "Has a camera waiver already. Nothing was sent.";
          const there = waiting.find(({ key }) => key === row.key);
          if (!there) return "Not waiting in setup any more. Nothing was sent.";
          return there.login === row.login && there.name === row.name
            ? ""
            : `Now at this computer: ${there.name}. Nothing was sent.`;
        },
        send: async (row) => {
          const minutes = minutesFor(length, endsAt, serverNow());
          const body = waiverBody(row.key, "camera", why, minutes);
          if (!body) return { state: "refused", why: COMPUTER_NOT_KNOWN };
          const { answer, data } = await postOnce<Partial<Override>>(
            `${base}?action=grant-override`,
            body,
          );
          if (answer.state === "done" && data?.uid)
            onGranted({
              uid: data.uid,
              device_fingerprint: row.key,
              check_kind: "camera",
              reason: why,
              expires_at:
                data.expires_at ??
                new Date(serverNow() + minutes * 60_000).toISOString(),
              revoked: false,
              granted_by: data.granted_by ?? "",
            });
          return answer;
        },
        after: afterRun,
      });
      return true;
    },
    [
      reason,
      confirm,
      length,
      endsAt,
      serverNow,
      sending,
      readWaivers,
      base,
      onGranted,
      afterRun,
      overrides.rows.length,
      mostListed,
    ],
  );

  const sum = sending.run && runSummary(sending.run.rows);
  const blocked =
    readiness.loaded && overrides.loaded && room.loaded
      ? ""
      : readiness.failed || overrides.failed || room.error
        ? "The students, the device reports or the waivers could not be loaded, so it is not known who waits. Trying again by itself."
        : "Loading…";
  const doubts = gateDoubts(gate);
  const warnings = [
    room.error
      ? "The students could not be refreshed, so somebody may be missing here. Trying again by itself."
      : "",
    room.cut &&
      `${room.cut}, longest silent first. Whoever just began setup may be missing here.`,
  ].filter(Boolean);
  const elsewhere = [
    [found.ready, "through every check already"],
    [found.permitted, "with a camera waiver already"],
    [found.inUse, "on a computer that somebody writes the exam on"],
    [found.noDevice, "without a computer the server knows"],
    [found.notKnown.length, "on a computer that is not known"],
  ].filter(([count]) => Number(count) > 0);

  return (
    <>
      <button
        type="button"
        onClick={() => onOpen(true)}
        className={`${SMALL_BUTTON} font-normal`}
      >
        {busy && sum
          ? `Waiving the camera: ${sum.settled} of ${sum.total}`
          : "Waive the camera for several…"}
        {!busy && sum && sum.left > 0 && ` (${sum.left} not done)`}
      </button>
      <SeveralDialog
        open={open}
        onClose={() => onOpen(false)}
        title="Waive the camera for several students"
        intro="For students who are in setup now on a computer without a webcam. Each waiver holds for one computer in this contest. New students appear here by themselves."
        rows={rows}
        blocked={blocked}
        empty="Nobody waits in setup without a camera waiver now. Students appear here when they begin setup."
        quick={[
          { note: NOTE.missing, label: "that reported no camera" },
          {
            note: NOTE.broken,
            label: "that reported a camera that does not work",
          },
        ]}
        colleges={colleges}
        warnings={warnings}
        fields={
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              Reason
              <input
                value={reason}
                maxLength={REASON_LENGTH}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Why, e.g. lab without webcams"
                className={DIALOG_FIELD}
              />
            </label>
            <div className="text-xs font-medium text-slate-700">
              <span aria-hidden="true">How long</span>
              <WaiverLengthField
                value={length}
                onChange={setChosen}
                endsAt={endsAt}
                now={now}
                className={DIALOG_FIELD}
              />
              <p className="mt-1 font-normal text-slate-500">
                {lengthNote(length, endsAt, now)}
              </p>
            </div>
          </div>
        }
        missing={reason.trim() ? "" : "Give a reason."}
        action={(count) =>
          count === 0 ? "Waive…" : `Waive for ${computers(count)}…`
        }
        onAction={grant}
        sending={sending}
        verb="Waiving the camera"
        doneText={(count) =>
          count === 0
            ? "No waiver was given."
            : `${computers(count)} may go on without a camera. Within about ten seconds the app shows the student "Continue with organizer approval".`
        }
        about={
          <div className="mt-4 space-y-2 text-xs text-slate-600">
            {rows.some((row) => row.note === NOTE.unreported) && (
              <p>
                &quot;Nothing reported&quot; does not say whether there is a
                webcam: older versions of the app do not tell. Ask in the room
                before you tick it.
              </p>
            )}
            {rows.some((row) => row.note === NOTE.broken) && (
              <p>
                &quot;{NOTE.broken}&quot; does not say why: it may be missing,
                not allowed or in use. Ask in the room before you tick it.
              </p>
            )}
            {elsewhere.length > 0 && (
              <p>
                Not in this list:{" "}
                {elsewhere
                  .map(([count, who]) => `${count} ${who}`)
                  .join(", ")}
                .
              </p>
            )}
            {found.notKnown.length > 0 && (
              <div>
                <p>
                  On a computer that is not known. Ask for this student&apos;s
                  computer in the room:
                </p>
                <SomeNames names={found.notKnown} />
              </div>
            )}
            {doubts.map((doubt) => (
              <p key={doubt} className="text-amber-900">
                {doubt}
              </p>
            ))}
          </div>
        }
      />
      {dialog}
    </>
  );
}
