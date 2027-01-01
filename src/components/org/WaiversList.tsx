"use client";

import { useCallback, useMemo, useState } from "react";
import { ShieldOff } from "lucide-react";
import { useConfirm } from "@/components/org/ConfirmDialog";
import {
  computers,
  SeveralDialog,
  SMALL_BUTTON,
  type SeveralRow,
} from "@/components/org/SeveralDialog";
import { SomeNames } from "@/components/org/WaiveSeveral";
import {
  ownerOf,
  waiverCheck,
  whenLabel,
} from "@/lib/client/cameraWaivers";
import type { Override } from "@/lib/client/issuesInbox";
import type { SessionRow } from "@/lib/client/orgNotifications";
import type { useColleges } from "@/lib/client/useColleges";
import { postOnce, useSendEach } from "@/lib/client/useSendEach";
import type { WholeList } from "@/lib/client/wholeList";
import { gateCheckLabel } from "@/lib/invigilation-words";

const waivers = (count: number) =>
  `${count.toLocaleString("en")} ${count === 1 ? "waiver" : "waivers"}`;

/** Every waiver the page knows of, whom it belongs to, and taking it back. */
export function WaiversList({
  base,
  overrides,
  cut,
  sessions,
  colleges,
  serverNow,
  desktop,
  busy,
  onRevoke,
  readWaivers,
  onRevoked,
  afterRun,
}: {
  base: string;
  overrides: Override[];
  /** Says that the server listed only the newest. Empty when it is all. */
  cut: string;
  sessions: SessionRow[];
  colleges: ReturnType<typeof useColleges>;
  serverNow: () => number;
  desktop: boolean;
  /** The waiver that is being revoked by its own button. */
  busy: string | null;
  onRevoke: (uid: string) => void;
  readWaivers: () => Promise<WholeList<Override> | null>;
  onRevoked: (uid: string) => void;
  afterRun: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [dialog, confirm] = useConfirm();
  const sending = useSendEach<SeveralRow>();
  const { collegeOf } = colleges;
  const now = serverNow();
  const owned = useMemo(
    () =>
      overrides.map((grant) => ({
        grant,
        owner: ownerOf(grant.device_fingerprint, sessions, collegeOf),
      })),
    [overrides, sessions, collegeOf],
  );
  const live = overrides.filter((grant) => !grant.revoked);
  const rows = useMemo(
    () =>
      owned
        .filter(({ grant }) => !grant.revoked && grant.check_kind === "camera")
        .map(
          ({ grant, owner }): SeveralRow => ({
            key: grant.uid,
            name: owner?.name ?? "Unknown student",
            login: owner?.login || grant.device_fingerprint.slice(0, 20),
            colleges: owner?.colleges ?? [],
            note: grant.reason,
          }),
        ),
    [owned],
  );

  const revoke = useCallback(
    async (picked: SeveralRow[]) => {
      const ok = await confirm({
        title: `Revoke ${waivers(picked.length)}?`,
        body: (
          <>
            <SomeNames names={picked.map((row) => row.name)} />
            <p>
              Whoever is still in setup is stopped at the camera again. Whoever
              is in the exam stays in it, and needs a camera or a new waiver if
              they have to go through setup again.
            </p>
          </>
        ),
        confirmLabel: `Revoke ${waivers(picked.length)}`,
        danger: true,
      });
      if (!ok) return false;
      sending.start(picked, {
        check: waiverCheck(readWaivers, (listed) => {
          const over = new Set(
            listed.filter((grant) => grant.revoked).map((grant) => grant.uid),
          );
          return (row) => (over.has(row.key) ? "done" : "open");
        }),
        stillNeeded: () => "",
        send: async (row) => {
          const { answer } = await postOnce(
            `${base}?action=revoke-override&uid=${row.key}`,
          );
          if (answer.state === "done") onRevoked(row.key);
          return answer;
        },
        after: afterRun,
      });
      return true;
    },
    [confirm, sending, readWaivers, base, onRevoked, afterRun],
  );

  const whose = (owner: ReturnType<typeof ownerOf>) =>
    owner ? (
      <>
        {owner.name}
        {owner.colleges.length > 0 && (
          <span className="block text-xs font-normal text-slate-500">
            {owner.colleges.join(", ")}
          </span>
        )}
      </>
    ) : (
      <span className="font-normal text-slate-500">Not known</span>
    );
  const why = ({ reason, granted_by: by }: Override) =>
    (reason || by) && (
      <p
        title={reason}
        className="line-clamp-2 max-w-xs text-xs font-normal text-slate-500 [overflow-wrap:anywhere]"
      >
        {reason}
        {by && ` · given by ${by}`}
      </p>
    );
  // The server marks a waiver whose time is over like a revoked one.
  const until = (grant: Override) => {
    const end = Date.parse(grant.expires_at);
    if (!grant.revoked) return whenLabel(end, now);
    return end <= now ? `Ended ${whenLabel(end, now)}` : "Revoked";
  };
  const older = cut
    ? `${cut}, newest first. Older ones may still hold: they are not shown here and end by themselves.`
    : "";

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
          <ShieldOff className="h-4 w-4" />
          Waivers
          {live.length > 0 && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
              {live.length} active
            </span>
          )}
        </h3>
        {(rows.length > 1 || sending.run) && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={SMALL_BUTTON}
          >
            Revoke several…
          </button>
        )}
      </div>
      {older && <p className="mb-3 text-xs text-amber-900">{older}</p>}
      {!desktop && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white xl:hidden">
          {owned.map(({ grant, owner }) => (
            <li
              key={grant.uid}
              className={`flex items-center justify-between gap-3 px-4 py-3 ${grant.revoked ? "opacity-50" : ""}`}
            >
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="text-sm font-medium text-slate-900">
                  {gateCheckLabel(grant.check_kind)}
                </p>
                <div className="text-sm text-slate-900">{whose(owner)}</div>
                {why(grant)}
                <p className="break-all font-mono text-xs text-slate-600">
                  {grant.device_fingerprint.slice(0, 20)}
                </p>
                <p className="text-xs text-slate-500">
                  {grant.revoked ? until(grant) : `Expires ${until(grant)}`}
                </p>
              </div>
              {!grant.revoked && (
                <button
                  type="button"
                  onClick={() => onRevoke(grant.uid)}
                  disabled={busy === grant.uid}
                  className="flex-shrink-0 rounded-lg border border-red-200 px-3 py-2.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
                >
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {desktop && (
        <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white xl:block">
          <table
            aria-label="Device check waivers"
            className="w-full min-w-[640px] text-sm"
          >
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-2.5">
                  Check
                </th>
                <th scope="col" className="px-4 py-2.5">
                  Student
                </th>
                <th scope="col" className="px-4 py-2.5">
                  Device
                </th>
                <th scope="col" className="px-4 py-2.5">
                  Expires
                </th>
                <th scope="col" className="px-4 py-2.5 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {owned.map(({ grant, owner }) => (
                <tr
                  key={grant.uid}
                  className={grant.revoked ? "opacity-50" : undefined}
                >
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {gateCheckLabel(grant.check_kind)}
                    {why(grant)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-900 [overflow-wrap:anywhere]">
                    {whose(owner)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                    {grant.device_fingerprint.slice(0, 20)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">
                    {until(grant)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {!grant.revoked && (
                      <button
                        type="button"
                        onClick={() => onRevoke(grant.uid)}
                        disabled={busy === grant.uid}
                        className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
                      >
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <SeveralDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Revoke several camera waivers"
        intro={
          older || "The camera waivers of this contest that hold now, one per computer."
        }
        rows={rows}
        blocked=""
        empty="No camera waiver holds now."
        everyCollege
        colleges={colleges}
        missing=""
        action={(count) =>
          count === 0 ? "Revoke…" : `Revoke ${waivers(count)}…`
        }
        onAction={revoke}
        sending={sending}
        verb="Revoking"
        doneText={(count) =>
          `${waivers(count)} revoked.${cut && ` ${cut}, so older ones may still hold.`}`
        }
      />
      {dialog}
    </section>
  );
}
