"use client";

import { useState } from "react";
import {
  lengthNote,
  offeredLength,
  WaiverLengthField,
} from "@/components/org/WaiverLengthField";
import {
  COMPUTER_NOT_KNOWN,
  isOneComputer,
  usualLength,
  type WaiverLength,
} from "@/lib/client/cameraWaivers";
import { gateCheckLabel } from "@/lib/invigilation-words";

const FIELD =
  "min-h-11 xl:min-h-0 w-full rounded border border-slate-300 px-2 py-2 text-base xl:py-1 xl:text-xs";

/** Waiving a check is a judgement an invigilator makes in person, so the
 * reason is asked for rather than optional-and-forgotten. */
export function GrantWaiver({
  checks,
  device,
  busy,
  endsAt,
  serverNow,
  onGrant,
}: {
  checks: string[];
  device: string;
  busy: boolean;
  /** Left out for a practice contest. */
  endsAt?: string;
  serverNow: () => number;
  onGrant: (checkKind: string, reason: string, length: WaiverLength) => void;
}) {
  const [open, setOpen] = useState(false);
  const [checkKind, setCheckKind] = useState(checks[0] ?? "");
  const [reason, setReason] = useState("");
  // Null follows the check: what is usual for a camera is long for a program.
  const [chosen, setChosen] = useState<WaiverLength | null>(null);

  if (!isOneComputer(device))
    return <p className="text-xs text-slate-600">{COMPUTER_NOT_KNOWN}</p>;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 xl:min-h-0 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs text-slate-700 hover:border-slate-900 xl:w-auto xl:py-1.5"
      >
        Waive…
      </button>
    );
  }

  const now = serverNow();
  const length = offeredLength(chosen ?? usualLength(checkKind), endsAt, now);
  return (
    <div className="ml-auto space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-left xl:max-w-xs">
      <select
        aria-label="Check to waive"
        value={checkKind}
        onChange={(e) => setCheckKind(e.target.value)}
        className={FIELD}
      >
        {checks.map((check) => (
          <option key={check} value={check}>
            {gateCheckLabel(check)}
          </option>
        ))}
      </select>
      <input
        aria-label="Reason for waiver"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Why, e.g. verified in person"
        className={FIELD}
      />
      <WaiverLengthField
        value={length}
        onChange={setChosen}
        endsAt={endsAt}
        now={now}
        className={FIELD}
      />
      <p className="text-xs text-slate-500">
        {lengthNote(length, endsAt, now)} For {device.slice(0, 12)}… only.
      </p>
      <div className="flex gap-2 xl:gap-1">
        <button
          type="button"
          onClick={() => {
            onGrant(checkKind, reason, length);
            setOpen(false);
            setReason("");
            setChosen(null);
          }}
          disabled={busy || !reason.trim()}
          title={reason.trim() ? undefined : "Give a reason"}
          className="min-h-11 xl:min-h-0 flex-1 rounded bg-slate-900 px-2.5 py-2 text-xs font-medium text-white disabled:opacity-40 xl:flex-none xl:py-1"
        >
          Grant
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-11 xl:min-h-0 flex-1 rounded px-2 py-2 text-xs text-slate-500 xl:flex-none xl:py-1"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
