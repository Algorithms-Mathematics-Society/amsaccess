"use client";

import {
  memo,
  startTransition,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { useContestRead } from "@/lib/client/useContestRead";
import { useUnsavedCredentials } from "@/lib/client/useUnsavedCredentials";
import { useOrgSessions } from "@/lib/client/useOrgSessions";
import { RowPager, usePagedRows } from "./RowPager";
import { SessionFreshness } from "./SessionFreshness";
import { participantEntered } from "@/lib/client/orgEntry";
import {
  ROSTER_VIEWS,
  matchesRosterView,
  rosterCsv,
  signedInCount,
  type RosterView,
} from "@/lib/client/rosterViews";
import { PeopleFilters } from "@/components/org/PeopleFilters";
import { useTeamRoster } from "@/lib/client/useTeamRoster";
import {
  NO_FILTER,
  applyPeopleFilter,
  optionsFrom,
  type PeopleFilter,
} from "@/lib/client/peopleFilter.ts";
import { SkeletonTable } from "@/components/org/Skeleton";
import Link from "next/link";
import { ParticipantModal } from "@/components/org/ParticipantModal";
import { extractEmails } from "@/lib/roster";
import { useOrgRole } from "@/lib/client/useOrgRole";
import { useApiQuery } from "@/lib/client/useApiQuery";
import { AddFromAccess } from "./AddFromAccess";
import { SignInCodeDialog } from "./SignInCodeDialog";
import { useConfirm } from "./ConfirmDialog";
import {
  AlertTriangle,
  Check,
  ClipboardList,
  Copy,
  Download,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  Plus,
  Printer,
  RefreshCw,
  Undo2,
  Upload,
  Ban,
  Users,
  X,
} from "lucide-react";

type Participant = {
  user_uid: string;
  login_id: string;
  display_name: string;
  revoked: boolean;
  last_login_at: string | null;
  // False between "issue" and the first send or slip: a handle with a lock
  // and no key. Login is impossible until one of those happens.
  has_passphrase: boolean;
  email: string;
  // The latest credential email for this contest: "" | queued | sent | failed | bounced…
  mail_status: string;
  /** From the directory profile. "" when nobody filled it in. */
  college: string;
  /** The machine they sat *this* contest on, "" if they never checked in. */
  device_os: string;
};

type CredentialPlan = {
  ready: number;
  holders: number;
  no_email: number;
  no_credential: number;
  revoked?: number;
  holder_names: string[];
  no_email_names: string[];
  no_credential_names: string[];
};

type QueuedBatch = { uid: string; total: number; label: string };

type IssuedCredential = {
  login_id: string;
  password: string;
  display_name: string;
  user_uid: string;
};

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error((data as { error?: string }).error ?? "Request failed.");
  return data as T;
}

function toCsv(rows: IssuedCredential[]): string {
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  return [
    "login_id,password,display_name",
    ...rows.map((r) =>
      [r.login_id, r.password, r.display_name].map(escape).join(","),
    ),
  ].join("\n");
}

function download(filename: string, contents: string): void {
  const url = URL.createObjectURL(
    new Blob([contents], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function credentialMessage(
  row: IssuedCredential,
  contestTitle: string,
): string {
  return [
    `Hello ${row.display_name},`,
    "",
    `These are your credentials for ${contestTitle}:`,
    `Login ID: ${row.login_id}@access`,
    `Password: ${row.password}`,
    "",
    "Please keep these credentials private.",
  ].join("\n");
}

export function ParticipantsPanel(props: {
  contestUid: string;
  contestTitle: string;
  isPractice?: boolean;
  live?: boolean;
  /** Whether this role may read the live invigilation feed (person panel). */
  notificationsEnabled?: boolean;
}) {
  return <ParticipantsContent key={props.contestUid} {...props} />;
}

function ParticipantsContent({
  contestUid,
  contestTitle,
  isPractice = false,
  live = false,
  notificationsEnabled = false,
}: {
  contestUid: string;
  contestTitle: string;
  /** A rehearsal needs candidates who do not exist and must not. */
  isPractice?: boolean;
  live?: boolean;
  notificationsEnabled?: boolean;
}) {
  const {
    entered,
    error: entryError,
    loaded: entryLoaded,
    cut: entryCut,
    refresh: refreshEntry,
  } = useOrgSessions(contestUid, live);
  const {
    data: latestRoster,
    error,
    refreshing,
    open,
    load: retryRoster,
    refreshAfterWrite: load,
  } = useContestRead<Participant[]>("participants");
  // Keep the initial large table out of the tab-click render. Adopt this
  // visit's read only once it settles; later refreshes retain the current
  // table, while authorization loss still clears its data immediately.
  const [rosterReady, setRosterReady] = useState(false);
  const roster = rosterReady ? latestRoster : null;
  const [adding, setAdding] = useState(false);
  const [pickingFromAccess, setPickingFromAccess] = useState(false);

  // Keep the bulk view in memory while this visited tab stays mounted.
  // Individual passwords remain retrievable through Show Credentials.
  const [issued, setIssued] = useState<IssuedCredential[] | null>(null);
  const [saved, setSaved] = useState(false);
  // Said after a roster add that minted nothing. Without it the screen just
  // goes back to the table and five hundred people arriving looks identical
  // to nothing happening.
  const [added, setAdded] = useState<RosterAdd | null>(null);
  const { role } = useOrgRole();
  const isIntern = role === "intern";

  useEffect(() => {
    let active = true;
    const settled = () => {
      if (active) setRosterReady(true);
    };
    void open().then(settled, settled);
    return () => {
      active = false;
    };
  }, [open]);

  /** What to show after people were added, which depends on what was minted. */
  const absorb = useCallback(
    (result: RosterAdd) => {
      if (result.credentials.length > 0) {
        // Keep the new bulk credentials visible until saved.
        setIssued(result.credentials);
        setSaved(false);
      } else {
        setAdded(result);
      }
      void load();
    },
    [load],
  );

  useUnsavedCredentials(issued !== null && !saved);

  const { active, signedIn, unkeyed, rosterUids } = useMemo(() => {
    let unkeyed = 0;
    const rosterUids = new Set<string>();
    for (const row of roster ?? []) {
      rosterUids.add(row.user_uid);
      if (!row.revoked && !row.has_passphrase) unkeyed++;
    }
    return { ...signedInCount(roster ?? []), unkeyed, rosterUids };
  }, [roster]);

  if (issued !== null) {
    return (
      <IssuedCredentials
        rows={issued}
        contestTitle={contestTitle}
        saved={saved}
        onSaved={() => setSaved(true)}
        onDone={() => {
          setIssued(null);
          setSaved(false);
          void load();
        }}
      />
    );
  }

  return (
    <div>
      {roster && refreshing && (
        <p role="status" className="mb-2 text-xs text-slate-500">
          Updating roster…
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {roster !== null && (
          <div className="text-sm text-slate-500">
            <p>
              <span className="font-medium text-slate-900">
                Signed in: {signedIn.toLocaleString()} of{" "}
                {active.toLocaleString()} active
              </span>
              {unkeyed > 0 && ` · ${unkeyed} awaiting a passphrase`}
              {roster.length > active && ` · ${roster.length - active} revoked`}
            </p>
            <p className="mt-0.5 text-xs">
              Counts anyone who has ever signed in to the app with this login,
              for any contest.
            </p>
          </div>
        )}
        <SessionFreshness contestUid={contestUid} />
        {roster === null && (!error || refreshing) && (
          <div
            className="h-4 w-56 animate-pulse rounded bg-slate-200"
            aria-hidden="true"
          />
        )}
        <div className="flex max-w-full flex-wrap items-center gap-2 [&>a]:min-h-9 [&>a]:whitespace-nowrap [&>button]:min-h-9 [&>button]:whitespace-nowrap [&>div>button]:min-h-9 [&>div>button]:whitespace-nowrap">
          <CredentialMail contestUid={contestUid} onChange={load} />
          {roster !== null && roster.length > 0 && (
            <a
              href={`/api/org/contests/${contestUid}/participants/export.csv`}
              download
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition hover:border-slate-900"
            >
              <Download className="h-4 w-4" />
              Export roster
            </a>
          )}
          {isPractice && (
            <SeedTestParticipants contestUid={contestUid} onSeeded={absorb} />
          )}
          {/* Both of these read the directory, which an intern may not, so
              for them they would be buttons that always fail. */}
          {!isIntern && (
            <>
              <CopyFromRoster contestUid={contestUid} onCopied={absorb} />
              <button
                type="button"
                onClick={() => setPickingFromAccess(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition hover:border-slate-900"
              >
                <Users className="h-4 w-4" />
                Add from Access
              </button>
              <button
                type="button"
                onClick={() => setAdding((v) => !v)}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Add participants
              </button>
            </>
          )}
        </div>
      </div>

      {pickingFromAccess && (
        <AddFromAccess
          contestUid={contestUid}
          // The roster's own user uids, so people already here are not offered
          // again — adding them twice is harmless but looks like a mistake.
          alreadyOnRoster={rosterUids}
          onAdded={(result, finished) => {
            if (finished) setPickingFromAccess(false);
            absorb({
              ...result,
              // Anyone who already held a passphrase comes back with none, so
              // the one-time screen only opens if there is something on it.
              credentials: result.credentials.filter((row) => row.password),
            });
          }}
          onClose={() => setPickingFromAccess(false)}
        />
      )}

      {adding && (
        <ImportCsv
          contestUid={contestUid}
          onAdded={(result) => {
            setAdding(false);
            absorb(result);
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {added !== null && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <p className="font-medium">
            {added.added.toLocaleString()} added
            {added.already_on_roster > 0 &&
              ` · ${added.already_on_roster.toLocaleString()} were already on the roster`}
          </p>
          <p className="mt-1 text-emerald-800">
            They have a login and no passphrase yet. Send it with{" "}
            <strong>Credentials by email</strong>, or use Show Credentials for a
            printed slip.
          </p>
          <button
            type="button"
            onClick={() => setAdded(null)}
            className="mt-2 rounded-lg bg-emerald-700 px-3 py-1 text-xs font-medium text-white"
          >
            Done
          </button>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
          {roster !== null && " Showing the last roster."}{" "}
          <button
            type="button"
            className="underline disabled:opacity-50"
            disabled={refreshing}
            onClick={() => void retryRoster()}
          >
            {refreshing ? "Retrying roster…" : "Retry roster"}
          </button>
        </p>
      )}

      <p className="mb-3 text-xs text-slate-500" role="status">
        Green names have started this contest. Signing in alone does not confirm
        entry.
        {entryCut &&
          ` ${entryCut}, so some people who entered are not marked.`}
        {!entryLoaded && !entryError && " Checking entry status…"}
        {entryError && (
          <>
            {" "}
            {entryError}{" "}
            {entryLoaded
              ? "Showing last confirmed entries."
              : "Entry is unconfirmed."}{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void refreshEntry().catch(() => {})}
            >
              Retry entry status
            </button>
          </>
        )}
      </p>
      {roster === null && (!error || refreshing) && (
        /* The table's own shape. A bare "Loading…" under the tab strip said
           nothing and left the panel empty, so the page jumped when 1,300
           rows arrived. */
        <div
          className="rounded-xl border border-slate-200 bg-white p-4"
          aria-busy="true"
        >
          <span className="sr-only">Loading participants</span>
          <div className="mb-3 h-8 w-full animate-pulse rounded bg-slate-100" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="mb-2 h-9 w-full animate-pulse rounded bg-slate-50"
            />
          ))}
        </div>
      )}

      {roster !== null && roster.length === 0 && !adding ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Users className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-700">
            No participants yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Add a roster and the platform issues each person a login ID and
            password to use in the proctor app.
          </p>
        </div>
      ) : (
        roster !== null &&
        roster.length > 0 && (
          <RosterTable
            contestUid={contestUid}
            contestTitle={contestTitle}
            entered={entered}
            entryLoaded={entryLoaded && !entryCut}
            rows={roster}
            onChange={load}
            notificationsEnabled={notificationsEnabled}
          />
        )
      )}
    </div>
  );
}

/**
 * A contest roster, as a file of email addresses.
 *
 * Everyone in a contest must already be in Access, because that is where a
 * person's college, reference and resume live. A CSV that could invent people
 * made a second, emptier record for someone who may already be in there and
 * split their contest history across both.
 *
 * So the file is read for addresses only — column order is not assumed and a
 * header needs no special case — and those are resolved against the directory
 * *before* anything is issued. Addresses it does not know are shown as work to
 * do on the Participants page, not provisioned.
 */
function ImportCsv({
  contestUid,
  onAdded,
  onCancel,
}: {
  contestUid: string;
  onAdded: (result: RosterAdd) => void;
  onCancel: () => void;
}) {
  const [fileName, setFileName] = useState("");
  // Defer first-password hashing during bulk import unless slips are needed.
  const [printSlips, setPrintSlips] = useState(false);
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function readFile(file: File) {
    setError("");
    setResolved(null);
    setFileName(file.name);
    setBusy(true);
    try {
      const emails = extractEmails(await file.text());
      if (emails.length === 0) {
        setError("No email addresses were found in that file.");
        return;
      }
      setResolved(
        await json<Resolved>(
          await fetch(`/api/org/contests/${contestUid}/participants/resolve`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ emails }),
          }),
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "That file could not be read.",
      );
    } finally {
      setBusy(false);
    }
  }

  // Already on the roster is not an error and not work: adding them again is
  // a no-op, so they are counted separately and simply not re-sent.
  const toAdd = (resolved?.matched ?? []).filter((m) => !m.already_on_roster);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      onAdded(
        await json<RosterAdd>(
          await fetch(
            `/api/org/contests/${contestUid}/participants/from-directory`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                emails: toAdd.map((m) => m.email),
                issue_passphrases: printSlips,
              }),
            },
          ),
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add them.");
    } finally {
      setBusy(false);
    }
  }

  const already = (resolved?.matched ?? []).length - toAdd.length;

  return (
    <div className="mb-4 rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-medium text-slate-700">
        Import a CSV of emails
      </p>
      <p className="mb-3 text-xs text-slate-500">
        One address per row, or any column that holds one — order does not
        matter and a header row is ignored. Everyone must already be in{" "}
        <Link
          href="/org/participants"
          className="underline hover:text-slate-900"
        >
          Participants
        </Link>
        ; a contest does not create people, because that is where their college,
        reference and resume live.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 transition hover:border-slate-900">
          <Upload className="h-4 w-4" />
          Choose file
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = ""; // the "fix the CSV and import again" path re-picks the same file
              if (file) void readFile(file);
            }}
          />
        </label>
        {fileName && (
          <span className="font-mono text-xs text-slate-500">{fileName}</span>
        )}
        {busy && !resolved && (
          <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
        )}
      </div>

      {resolved && (
        <div className="mt-3 space-y-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-xs font-medium text-slate-600">
              <span className="text-emerald-700">{toAdd.length} to add</span>
              {already > 0 && (
                <span className="text-slate-500">{` · ${already} already on the roster`}</span>
              )}
              {resolved.unknown.length > 0 && (
                <span className="text-amber-700">{` · ${resolved.unknown.length} not in Access`}</span>
              )}
            </p>
            <ul className="max-h-40 space-y-0.5 overflow-y-auto text-xs">
              {toAdd.slice(0, 50).map((m) => (
                <li
                  key={m.uid}
                  className="flex flex-wrap items-baseline gap-x-2"
                >
                  <span className="font-medium text-slate-800">
                    {m.display_name}
                  </span>
                  <span className="font-mono text-slate-500">{m.email}</span>
                  {m.college && (
                    <span className="text-slate-400">{m.college}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {resolved.unknown.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="mb-1 text-xs font-medium text-amber-900">
                Not in Access — add them on{" "}
                <Link href="/org/participants" className="underline">
                  Participants
                </Link>{" "}
                first, then import again
              </p>
              <ul className="max-h-28 space-y-0.5 overflow-y-auto font-mono text-xs text-amber-800">
                {resolved.unknown.slice(0, 50).map((email) => (
                  <li key={email}>{email}</li>
                ))}
              </ul>
              {resolved.unknown.length > 50 && (
                <p className="mt-1 text-xs text-amber-700">
                  …and {resolved.unknown.length - 50} more
                </p>
              )}
            </div>
          )}

          {resolved.invalid.length > 0 && (
            <p className="text-xs text-slate-500">
              {resolved.invalid.length} cell
              {resolved.invalid.length === 1 ? "" : "s"} skipped as not an
              address.
            </p>
          )}
        </div>
      )}

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

      <label className="mt-3 flex items-start gap-2 text-xs text-slate-600">
        <input
          type="checkbox"
          checked={printSlips}
          onChange={(event) => setPrintSlips(event.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300"
        />
        <span>
          Create credentials now for printed slips. Existing passwords stay
          unchanged. Leave this off to send credentials by email later.
        </span>
      </label>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy || toAdd.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy ? "Adding…" : `Add ${toAdd.length || ""}`}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:text-slate-900"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * Invent a handful of candidates for a rehearsal.
 *
 * Every other way of adding somebody selects them from the directory, which
 * is right for a real round and useless for a dry run: the people you want
 * do not exist and must not, and an intern — whose whole job is the dry run
 * — may not read the directory at all. So this is the one place a contest
 * authors a person, and it is offered only on a practice contest.
 *
 * Their slips come back once, as slips always do.
 */
type RosterSource = {
  uid: string;
  title: string;
  status: string;
  is_practice: boolean;
  starts_at: string;
  participants: number;
};

/**
 * Copy another contest's roster onto this one.
 *
 * The same round is routinely run twice, a practice sitting and then the
 * real one, against the same people. Doing that meant exporting a CSV from
 * one contest and importing it into the other, which resolved everybody by
 * email and reported anyone whose address had since changed as missing from
 * the directory. The people were already there; only the spreadsheet had
 * gone stale.
 */
function CopyFromRoster({
  contestUid,
  onCopied,
}: {
  contestUid: string;
  onCopied: (result: RosterAdd) => void;
}) {
  const [open, setOpen] = useState(false);
  const [sources, setSources] = useState<RosterSource[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, confirm] = useConfirm();
  const previewRequest = useRef<AbortController | null>(null);
  useEffect(() => () => previewRequest.current?.abort(), []);

  useEffect(() => {
    if (!open || sources !== null) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const rows = await json<RosterSource[]>(
          await fetch(`/api/org/contests/${contestUid}/participants/sources`, {
            cache: "no-store",
            signal: controller.signal,
          }),
        );
        if (!controller.signal.aborted) setSources(rows);
      } catch (err) {
        if (!controller.signal.aborted) {
          setSources([]);
          setError(
            err instanceof Error ? err.message : "Could not list contests.",
          );
        }
      }
    })();
    return () => {
      controller.abort();
    };
  }, [open, sources, contestUid]);

  async function readPreview(signal: AbortSignal) {
    const [freshSources, sourceRows, targetRows] = await Promise.all([
      fetch(`/api/org/contests/${contestUid}/participants/sources`, {
        cache: "no-store",
        signal,
      }).then(json<RosterSource[]>),
      fetch(`/api/org/contests/${chosen}/participants`, {
        cache: "no-store",
        signal,
      }).then(json<Participant[]>),
      fetch(`/api/org/contests/${contestUid}/participants`, {
        cache: "no-store",
        signal,
      }).then(json<Participant[]>),
    ]);
    if (
      !Array.isArray(freshSources) ||
      !Array.isArray(sourceRows) ||
      !Array.isArray(targetRows) ||
      ![...sourceRows, ...targetRows].every(
        (row) =>
          typeof row?.user_uid === "string" && row.user_uid.trim().length > 0,
      )
    ) {
      throw new Error(
        "Roster membership could not be verified: invalid member identifiers.",
      );
    }
    const source = freshSources.find((row) => row?.uid === chosen);
    if (
      !source ||
      !Number.isSafeInteger(source.participants) ||
      source.participants < 0
    ) {
      throw new Error(
        "Source membership could not be verified: invalid advertised count.",
      );
    }
    const sourceUids = [
      ...new Set(sourceRows.map((row) => row.user_uid)),
    ].sort();
    const targetUids = [
      ...new Set(targetRows.map((row) => row.user_uid)),
    ].sort();
    if (sourceUids.length !== source.participants) {
      throw new Error(
        "Source membership could not be verified against its advertised count. Refresh the roster and try again.",
      );
    }
    const target = new Set(targetUids);
    const overlap = sourceUids.filter((uid) => target.has(uid)).length;
    return {
      source,
      sourceUids,
      targetUids,
      overlap,
      additions: sourceUids.length - overlap,
    };
  }

  async function copy() {
    if (!chosen) return;
    const controller = new AbortController();
    previewRequest.current?.abort();
    previewRequest.current = controller;
    setBusy(true);
    setError("");
    try {
      const preview = await readPreview(controller.signal);
      if (controller.signal.aborted) return;
      const ok = await confirm({
        title: `Copy roster from ${preview.source.title}?`,
        body: (
          <>
            <p>
              {preview.sourceUids.length} source members · {preview.overlap}{" "}
              already on this roster · {preview.additions} to add
            </p>
            <p>
              Existing logins are kept. Membership is checked again before
              copying; other organizers can still change a roster while the copy
              runs.
            </p>
          </>
        ),
        confirmLabel: `Confirm add ${preview.additions}`,
      });
      if (!ok || controller.signal.aborted) return;
      const current = await readPreview(controller.signal);
      if (controller.signal.aborted) return;
      if (
        JSON.stringify(current.sourceUids) !==
          JSON.stringify(preview.sourceUids) ||
        JSON.stringify(current.targetUids) !==
          JSON.stringify(preview.targetUids)
      ) {
        throw new Error(
          "Roster membership changed. Preview the roster again before confirming.",
        );
      }
      const result = await json<RosterAdd>(
        await fetch(
          `/api/org/contests/${contestUid}/participants/from-contest`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ source_contest_uid: chosen }),
          },
        ),
      );
      setOpen(false);
      setChosen("");
      onCopied(result);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(
        err instanceof Error ? err.message : "Could not copy that roster.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition hover:border-slate-900"
      >
        <ClipboardList className="h-4 w-4" />
        Add from roster
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={chosen}
        onChange={(event) => setChosen(event.target.value)}
        disabled={sources === null || busy}
        aria-label="Copy the roster from"
        className="max-w-[260px] rounded-lg border border-slate-300 px-2 py-1.5 text-sm disabled:opacity-50"
      >
        <option value="">
          {sources === null
            ? "Loading contests…"
            : sources.length === 0
              ? "No other contest has a roster"
              : "Copy from…"}
        </option>
        {(sources ?? []).map((row) => (
          <option key={row.uid} value={row.uid}>
            {row.title} ({row.participants})
            {row.is_practice ? " · practice" : ""}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => void copy()}
        disabled={busy || !chosen}
        className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
      >
        {busy ? "Checking roster…" : "Preview roster"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setOpen(false);
          setError("");
        }}
        className="rounded-lg px-2 py-1.5 text-sm text-slate-500 hover:text-slate-900"
      >
        Cancel
      </button>
      {error && (
        <span role="alert" className="text-xs text-red-600">
          {error}
        </span>
      )}
      {dialog}
    </div>
  );
}

function SeedTestParticipants({
  contestUid,
  onSeeded,
}: {
  contestUid: string;
  onSeeded: (result: RosterAdd) => void;
}) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function seed() {
    setBusy(true);
    setError("");
    try {
      const stamp = Date.now().toString(36);
      const rows = await json<IssuedCredential[]>(
        await fetch(`/api/org/contests/${contestUid}/participants`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            participants: Array.from({ length: count }, (_, i) => ({
              display_name: `Test Candidate ${String(i + 1).padStart(3, "0")}`,
              // Deliberately undeliverable. These are not people, and a
              // rehearsal must never be one typo away from mailing a real
              // address.
              email: `test-${stamp}-${i + 1}@participants.invalid`,
            })),
          }),
        }),
      );
      setOpen(false);
      onSeeded({ added: rows.length, already_on_roster: 0, credentials: rows });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add them.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition hover:border-slate-900"
      >
        <Plus className="h-4 w-4" />
        Add test candidates
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        min={1}
        max={200}
        value={count}
        onChange={(event) => setCount(Number(event.target.value))}
        aria-label="How many test candidates"
        className="w-16 rounded-lg border border-slate-300 px-2 py-1.5 text-sm tabular-nums"
      />
      <button
        type="button"
        onClick={() => void seed()}
        disabled={busy || count < 1}
        className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
      >
        {busy ? "Adding…" : `Add ${count}`}
      </button>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="rounded-lg px-2 py-1.5 text-sm text-slate-500 hover:text-slate-900"
      >
        Cancel
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

/** What `from-directory` answers with now that it does not always mint keys. */
export type RosterAdd = {
  added: number;
  already_on_roster: number;
  credentials: IssuedCredential[];
};

type Resolved = {
  matched: {
    email: string;
    uid: string;
    display_name: string;
    college: string;
    external_ref: string;
    already_on_roster: boolean;
  }[];
  unknown: string[];
  invalid: string[];
};

function IssuedCredentials({
  rows,
  contestTitle,
  saved,
  onSaved,
  onDone,
}: {
  rows: IssuedCredential[];
  contestTitle: string;
  saved: boolean;
  onSaved: () => void;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  function saveCsv() {
    const stamp = new Date().toISOString().slice(0, 10);
    download(
      `credentials-${contestTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${stamp}.csv`,
      toCsv(rows),
    );
    onSaved();
  }

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(toCsv(rows));
      setCopied(true);
      onSaved();
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked; the table is on screen and CSV still works.
    }
  }

  return (
    <div>
      <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
        <div className="flex gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-600" />
          <div>
            <p className="text-sm font-semibold text-amber-900">
              Save or share these credentials
            </p>
            <p className="mt-1 text-sm text-amber-800">
              Download or copy this bulk list before leaving the contest. You
              can switch tabs and return here. Show Credentials in the roster
              can retrieve individual passwords later; it does not restore this
              bulk list.
            </p>
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={saveCsv}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
        >
          <Download className="h-4 w-4" />
          Download CSV
        </button>
        <button
          type="button"
          onClick={() => {
            window.print();
          }}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:border-slate-900"
        >
          <Printer className="h-4 w-4" />
          Print slips
        </button>
        <button
          type="button"
          onClick={copyAll}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:border-slate-900"
        >
          {copied ? (
            <Check className="h-4 w-4 text-emerald-600" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
          {copied ? "Copied" : "Copy all"}
        </button>

        {!saved && (
          <button
            type="button"
            onClick={onSaved}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:border-slate-900"
          >
            I saved or printed these credentials
          </button>
        )}
        <button
          type="button"
          onClick={onDone}
          disabled={!saved}
          title={saved ? undefined : "Save or print them first"}
          className="ml-auto rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 enabled:hover:border-slate-900 disabled:opacity-40"
        >
          {saved ? "Done" : "Save them first"}
        </button>
      </div>

      <div
        ref={printRef}
        className="overflow-x-auto rounded-xl border border-slate-200 bg-white"
      >
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Name</th>
              <th className="px-4 py-2.5">Login ID</th>
              <th className="px-4 py-2.5">Password</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={row.login_id}>
                <td className="px-4 py-2.5 text-slate-700">
                  {row.display_name}
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-900">
                  {row.login_id}
                </td>
                <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                  {row.password}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-slate-500">
        {rows.length} credential{rows.length === 1 ? "" : "s"} for{" "}
        {contestTitle}. Participants enter these in the AMS Access proctor app.
      </p>
    </div>
  );
}

/** Keep urgent text edits local; a burst of typing publishes one roster filter.
 * The delay also avoids repeated expensive DOM removals while a word is typed.
 * Composition text is committed only after the IME finishes.
 */
function RosterFilters(props: ComponentProps<typeof PeopleFilters>) {
  const [draft, setDraft] = useState(props.value);
  const [composing, setComposing] = useState(false);
  const { value, onChange } = props;
  const pending =
    draft.needle !== value.needle ||
    draft.os !== value.os ||
    draft.college !== value.college;

  useEffect(() => {
    if (!pending || composing) return;
    // Dropdowns and Clear apply immediately; only text edits wait for a pause.
    const delay =
      draft.os !== value.os || draft.college !== value.college || !draft.needle
        ? 0
        : 120;
    const timer = setTimeout(
      () => startTransition(() => onChange(draft)),
      delay,
    );
    return () => clearTimeout(timer);
  }, [draft, value, onChange, pending, composing]);

  const controls = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector(
          '[role="dialog"]:not([aria-hidden="true"]):not([inert]), dialog[open]',
        )
      )
        return;
      const target = event.target as HTMLElement | null;
      if (
        event.key === "/" &&
        controls.current?.offsetParent &&
        !target?.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        event.preventDefault();
        controls.current?.querySelector<HTMLInputElement>("input")?.focus();
      } else if (
        event.key === "Escape" &&
        target === controls.current?.querySelector("input")
      ) {
        event.preventDefault();
        setDraft((previous) => ({ ...previous, needle: "" }));
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <div
      ref={controls}
      onCompositionStartCapture={() => setComposing(true)}
      onCompositionEndCapture={() => setComposing(false)}
    >
      <PeopleFilters
        {...props}
        value={draft}
        onChange={setDraft}
        pending={pending || composing}
      />
      <div
        className="mb-3 flex min-h-8 flex-wrap items-center gap-2 text-xs text-slate-600"
        aria-label="Active roster filters"
      >
        <span>
          {pending || composing
            ? "Updating results…"
            : `${props.showing} of ${props.total} participants`}
        </span>
        {draft.needle && (
          <button
            type="button"
            className="rounded border px-2 py-1"
            onClick={() =>
              setDraft((previous) => ({ ...previous, needle: "" }))
            }
          >
            Clear search
          </button>
        )}
        {draft.os && (
          <button
            type="button"
            className="rounded border px-2 py-1"
            onClick={() => setDraft((previous) => ({ ...previous, os: "" }))}
          >
            OS: {draft.os} ×
          </button>
        )}
        {draft.college && (
          <button
            type="button"
            className="rounded border px-2 py-1"
            onClick={() =>
              setDraft((previous) => ({ ...previous, college: "" }))
            }
          >
            College: {draft.college} ×
          </button>
        )}
        <span className="text-slate-500">/ to search · Esc clears search</span>
      </div>
    </div>
  );
}

const RosterTable = memo(function RosterTable({
  contestUid,
  contestTitle,
  rows,
  entered,
  entryLoaded,
  onChange,
  notificationsEnabled,
}: {
  contestUid: string;
  contestTitle: string;
  rows: Participant[];
  entered: Set<string>;
  entryLoaded: boolean;
  onChange: () => void;
  notificationsEnabled: boolean;
}) {
  // Opened over the contest instead of navigating away: /org/participants
  // belongs to the Students section, so Back from there abandons the contest.
  const overflowHintId = useId();
  const assignId = useId();
  const teamFilterId = useId();
  const tableScroll = useRef<HTMLDivElement>(null);
  const [tableOverflows, setTableOverflows] = useState(false);
  useEffect(() => {
    const scroll = tableScroll.current;
    const table = scroll?.firstElementChild;
    if (!scroll || !table) return;
    const update = () =>
      setTableOverflows(scroll.scrollWidth > scroll.clientWidth);
    const resize = new ResizeObserver(update);
    resize.observe(scroll);
    resize.observe(table);
    update();
    return () => resize.disconnect();
  }, []);
  const [openParticipant, setOpenParticipant] = useState<string | null>(null);
  const [reissued, setReissued] = useState<IssuedCredential | null>(null);
  const [codeFor, setCodeFor] = useState<Participant | null>(null);
  const closeCode = useCallback(() => setCodeFor(null), []);
  // Off in the API means a code could never be created, so nothing offers one.
  const codes = useApiQuery<{ available: boolean }>(
    "sign-in-codes",
    async () => json(await fetch("/api/org/sign-in-codes", { cache: "no-store" })),
    { staleMs: 5 * 60_000 },
  );
  const offerCodes = codes.data?.available === true;
  const [actions, setActions] = useState<Record<string, RowActionState>>({});
  const [confirmDialog, confirm] = useConfirm();
  const pending = useRef(new Set<string>());
  const reissueLock = useRef(false);

  // Which team each person sits on. A team contest's roster is read as
  // "who is on Hercules", and until this was here the answer lived on
  // another tab entirely.
  const teamRoster = useTeamRoster(contestUid);
  const [teamFilter, setTeamFilter] = useState("");
  const [assignTo, setAssignTo] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkSummary, setBulkSummary] = useState("");
  const bulkLock = useRef(false);
  const mounted = useRef(true);
  const requests = useRef(new Set<AbortController>());
  useEffect(() => {
    mounted.current = true;
    const stop = () => {
      mounted.current = false;
      for (const request of requests.current) request.abort();
    };
    window.addEventListener("ams:org-session-reset", stop);
    return () => {
      stop();
      window.removeEventListener("ams:org-session-reset", stop);
    };
  }, []);
  const acceptedEmails = useRef(new Set<string>());
  const unknownEmails = useRef(new Set<string>());
  const currentRows = useRef(rows);
  currentRows.current = rows;
  useEffect(() => {
    const settled = rows.filter(
      (row) =>
        row.mail_status !== "" &&
        row.mail_status !== "bounced" &&
        acceptedEmails.current.has(row.login_id),
    );
    if (!settled.length) return;
    for (const row of settled) acceptedEmails.current.delete(row.login_id);
    setActions((previous) => {
      const next = { ...previous };
      for (const row of settled)
        if (next[row.login_id]?.queued)
          next[row.login_id] = { ...next[row.login_id], queued: false };
      return next;
    });
  }, [rows]);
  const toggleSelected = useCallback((loginId: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(loginId)) next.delete(loginId);
      else next.add(loginId);
      return next;
    });
  }, []);
  const [reissueLocked, setReissueLocked] = useState(false);
  const [filter, setFilter] = useState<PeopleFilter>(NO_FILTER);
  const [view, setView] = useState<RosterView>("all");
  const [filterKey, setFilterKey] = useState(0);
  const resetFilters = () => {
    setFilter(NO_FILTER);
    setView("all");
    setTeamFilter("");
    setFilterKey((key) => key + 1);
  };

  const osOptions = useMemo(
    () => optionsFrom(rows, (row) => row.device_os),
    [rows],
  );
  const collegeOptions = useMemo(
    () => optionsFrom(rows, (row) => row.college),
    [rows],
  );

  /**
   * People who entered first, then the rest, each half keeping the roster's
   * own order. Mid-contest the only names that matter are the ones sitting
   * the paper, and they were scattered through two thousand rows of people
   * who never showed up.
   */
  const ordered = useMemo(() => {
    const here: Participant[] = [];
    const absent: Participant[] = [];
    for (const row of rows)
      (participantEntered(entered, row) ? here : absent).push(row);
    return here.concat(absent);
  }, [rows, entered]);

  const visible = useMemo(
    () =>
      applyPeopleFilter(ordered, filter, {
        fields: (row) => [
          row.display_name,
          row.login_id,
          row.email,
          row.college,
        ],
        os: (row) => row.device_os,
        college: (row) => row.college,
      })
        .filter((row) =>
          matchesRosterView(row, participantEntered(entered, row), view),
        )
        .filter((row) => {
          if (!teamFilter) return true;
          const placed = teamRoster.byUser.get(row.user_uid);
          // "none" is the one an organizer actually hunts for: the people a
          // draw left out are invisible in a list of 127 otherwise.
          if (teamFilter === "none") return !placed;
          return placed?.uid === teamFilter;
        }),
    [ordered, filter, entered, view, teamFilter, teamRoster.byUser],
  );

  const paged = usePagedRows(
    visible,
    JSON.stringify([filter, view, teamFilter]),
  );

  const viewCounts = useMemo(
    () =>
      Object.fromEntries(
        ROSTER_VIEWS.map(([key]) => [
          key,
          rows.reduce(
            (count, row) =>
              count +
              Number(
                matchesRosterView(row, participantEntered(entered, row), key),
              ),
            0,
          ),
        ]),
      ) as Record<RosterView, number>,
    [rows, entered],
  );

  const act = useCallback(
    async (loginId: string, action: RowAction, refresh = true) => {
      // State updates alone cannot guard two clicks in the same event turn.
      if (
        !mounted.current ||
        pending.current.has(loginId) ||
        (action === "credentials" && reissueLock.current)
      )
        return null;
      if (action === "reemail") {
        const row = currentRows.current.find(
          (candidate) => candidate.login_id === loginId,
        );
        if (!row || !canEmailParticipant(row)) return null;
        const uncertain = unknownEmails.current.has(loginId);
        const accepted = acceptedEmails.current.has(loginId);
        // A retry must be confirmed first (rowAction clears these flags when it is).
        if (uncertain || accepted) return null;
      }
      pending.current.add(loginId);
      if (action === "credentials") {
        reissueLock.current = true;
        setReissueLocked(true);
      }
      setActions((previous) => ({
        ...previous,
        [loginId]: {
          pending: action,
          error: "",
          queued: false,
          unknown: unknownEmails.current.has(loginId),
        },
      }));
      const controller = new AbortController();
      requests.current.add(controller);
      const timeout =
        !refresh || action === "credentials" || action === "restore"
          ? window.setTimeout(() => controller.abort(), 30_000)
          : undefined;
      let httpRejected = false;
      try {
        const response = await fetch(
          `/api/org/contests/${contestUid}/participants/${encodeURIComponent(loginId)}?action=${action}`,
          {
            method: "POST",
            signal: controller.signal,
          },
        );
        httpRejected = !response.ok;
        // A successful status with an unreadable body is ambiguous for an email
        // mutation. The general helper tolerates empty JSON, so parse this path
        // strictly to keep it out of automatic bulk retries.
        const result =
          (action === "reemail" || action === "credentials") && response.ok
            ? ((await response.json()) as QueuedBatch)
            : await json<IssuedCredential | Participant | QueuedBatch>(
                response,
              );
        if (action === "credentials") {
          const credential = result as IssuedCredential;
          if (
            typeof credential?.login_id !== "string" ||
            typeof credential.password !== "string" ||
            !credential.password
          ) {
            throw new Error(
              "Credential response was incomplete. Try Show Credentials again.",
            );
          }
          setReissued(credential);
        } else if (refresh && mounted.current) onChange();
        if (action === "reemail") acceptedEmails.current.add(loginId);
        setActions((previous) => ({
          ...previous,
          [loginId]: {
            pending: null,
            error: "",
            queued: action === "reemail" || acceptedEmails.current.has(loginId),
            unknown: unknownEmails.current.has(loginId),
          },
        }));
        return true;
      } catch (err) {
        const unknown = action === "reemail" && !httpRejected;
        if (unknown) {
          unknownEmails.current.add(loginId);
          setSelected((previous) => {
            const next = new Set(previous);
            next.delete(loginId);
            return next;
          });
        }
        const interrupted =
          action === "credentials"
            ? "Could not load credentials. Retry to show the same password."
            : action === "restore"
              ? "Could not confirm restoration. Refresh the roster or try again."
              : unknown
                ? "Request interrupted; its result is unknown. Refresh and check status before retrying."
                : null;
        setActions((previous) => ({
          ...previous,
          [loginId]: {
            pending: null,
            queued: false,
            unknown: unknownEmails.current.has(loginId),
            error:
              (!httpRejected && interrupted) ||
              (err instanceof Error
                ? err.message
                : `Could not ${action === "reemail" ? "queue the email" : action}.`),
          },
        }));
        if (action === "credentials") {
          reissueLock.current = false;
          setReissueLocked(false);
        }
        return unknown ? "unknown" : false;
      } finally {
        window.clearTimeout(timeout);
        requests.current.delete(controller);
        // Keep one credential dialog open at a time.
        if (action !== "credentials" || !reissueLock.current)
          pending.current.delete(loginId);
      }
    },
    [contestUid, onChange],
  );

  // Row buttons go through here so a one-click Revoke can't lock someone out by accident.
  const rowAction = useCallback(
    async (loginId: string, action: RowAction) => {
      if (action === "revoke" || action === "restore") {
        const restoring = action === "restore";
        const verb = restoring ? "Restore" : "Revoke";
        const name =
          currentRows.current.find(
            (candidate) => candidate.login_id === loginId,
          )?.display_name ?? loginId;
        const ok = await confirm({
          title: `${verb} ${name}’s login?`,
          body: (
            <p>
              {restoring
                ? "This re-enables their login across all their contests. Their existing password stays the same."
                : "This disables their login across all their contests. Records and submissions are kept. Use Undo revoke on their roster row to restore the login."}
            </p>
          ),
          confirmLabel: `${verb} login`,
          danger: !restoring,
        });
        if (!ok) return null;
      }
      if (action === "reemail") {
        const row = currentRows.current.find(
          (candidate) => candidate.login_id === loginId,
        );
        const uncertain = unknownEmails.current.has(loginId);
        if (
          row &&
          (uncertain ||
            (acceptedEmails.current.has(loginId) &&
              row.mail_status === "bounced"))
        ) {
          const ok = await confirm({
            title: `Send ${row.display_name} another credential email?`,
            body: (
              <p>
                The earlier request may still deliver, so this can send a second
                copy of the same credentials. Check their latest email status
                first.
              </p>
            ),
            confirmLabel: "Send another email",
          });
          if (!ok) return null;
          unknownEmails.current.delete(loginId);
          acceptedEmails.current.delete(loginId);
        }
      }
      return act(loginId, action);
    },
    [act, confirm],
  );

  const emailSelected = async () => {
    if (!mounted.current || bulkLock.current) return;
    const recipients = currentRows.current
      .filter(
        (row) =>
          selected.has(row.login_id) &&
          canEmailParticipant(row) &&
          !pending.current.has(row.login_id) &&
          !acceptedEmails.current.has(row.login_id) &&
          !unknownEmails.current.has(row.login_id),
      )
      .map((row) => row.login_id);
    if (recipients.length === 0) {
      setBulkSummary(
        "No selected participants are currently eligible. Busy, already queued and ineligible rows are skipped.",
      );
      return;
    }
    const recipientIds = new Set(recipients);
    const confirmed = new Map(
      currentRows.current
        .filter((row) => recipientIds.has(row.login_id))
        .map((row) => [
          row.login_id,
          {
            email: row.email,
            has_passphrase: row.has_passphrase,
            mail_status: row.mail_status,
          },
        ]),
    );
    const ok = await confirm({
      title: `Email credentials to ${recipients.length} selected participant${recipients.length === 1 ? "" : "s"}?`,
      body: (
        <p>
          This includes selected participants hidden by filters. Existing
          passwords stay unchanged. Delivery is not immediate.
        </p>
      ),
      confirmLabel: `Queue ${recipients.length} email${recipients.length === 1 ? "" : "s"}`,
    });
    if (!ok || bulkLock.current) return;
    bulkLock.current = true;
    setBulkBusy(true);
    setBulkSummary(`Queueing emails for ${recipients.length} participants…`);
    let index = 0;
    let queued = 0;
    let failed = 0;
    let unknown = 0;
    let skipped = 0;
    const worker = async () => {
      while (mounted.current && index < recipients.length) {
        const loginId = recipients[index++];
        // Revalidate just before sending: live refreshes or another row action
        // may have changed eligibility while this recipient waited for a slot.
        const before = confirmed.get(loginId);
        const current = currentRows.current.find(
          (row) => row.login_id === loginId,
        );
        if (
          !current ||
          !before ||
          current.email !== before.email ||
          current.has_passphrase !== before.has_passphrase ||
          current.mail_status !== before.mail_status
        ) {
          skipped++;
          continue;
        }
        const result = await act(loginId, "reemail", false);
        if (result === true) queued++;
        else if (result === false) failed++;
        else if (result === "unknown") unknown++;
        else skipped++;
      }
    };
    try {
      await Promise.all(
        Array.from({ length: Math.min(3, recipients.length) }, worker),
      );
      skipped += recipients.length - index;
      setBulkSummary(
        `${queued} queued · ${failed} failed · ${skipped} skipped · ${unknown} unknown. Queued means accepted for sending, not delivered. Failures are shown on their rows; nothing is retried automatically.`,
      );
      setSelected(
        (previous) =>
          new Set(
            [...previous].filter(
              (loginId) =>
                !acceptedEmails.current.has(loginId) &&
                !unknownEmails.current.has(loginId),
            ),
          ),
      );
    } finally {
      bulkLock.current = false;
      setBulkBusy(false);
      if (mounted.current) onChange();
    }
  };

  const revokeSelected = async () => {
    if (!mounted.current || bulkLock.current) return;
    const targets = currentRows.current
      .filter(
        (row) =>
          selected.has(row.login_id) &&
          !row.revoked &&
          !pending.current.has(row.login_id),
      )
      .map((row) => row.login_id);
    if (targets.length === 0) {
      setBulkSummary(
        "None of the selected participants can be revoked: they are already revoked or busy.",
      );
      return;
    }
    const ok = await confirm({
      title: `Revoke ${targets.length} login${targets.length === 1 ? "" : "s"}?`,
      body: (
        <p>
          This disables each selected login across all of that person’s
          contests. The selection includes participants hidden by filters.
          Records and submissions are kept. Use Undo revoke on each person’s
          roster row to restore their login.
        </p>
      ),
      confirmLabel: `Revoke ${targets.length}`,
      danger: true,
      typeToConfirm: targets.length > 1 ? "REVOKE" : undefined,
    });
    if (!ok || bulkLock.current) return;
    bulkLock.current = true;
    setBulkBusy(true);
    let index = 0;
    let done = 0;
    let skipped = 0;
    const failed = new Set<string>();
    setBulkSummary(`Revoking 0/${targets.length}…`);
    const worker = async () => {
      while (mounted.current && index < targets.length) {
        const loginId = targets[index++];
        const result = await act(loginId, "revoke", false);
        if (result === true) done++;
        else if (result === null) skipped++;
        else failed.add(loginId);
        if (mounted.current)
          setBulkSummary(
            `Revoking ${done + failed.size + skipped}/${targets.length}…`,
          );
      }
    };
    try {
      await Promise.all(
        Array.from({ length: Math.min(3, targets.length) }, worker),
      );
      skipped += targets.length - index;
      setBulkSummary(
        `${done} revoked · ${failed.size} failed · ${skipped} skipped. Failures are shown on their rows; nothing is retried automatically.`,
      );
      setSelected(failed); // keep only failures selected, ready to retry
    } finally {
      bulkLock.current = false;
      setBulkBusy(false);
      if (mounted.current) onChange();
    }
  };

  /** Move everyone selected onto one team, in a single request.
   *
   * One call per person leaves a half-applied allocation when the fifth
   * fails, and no way to see which four landed. The API takes the whole
   * selection or none of it.
   */
  const assignSelected = async () => {
    if (bulkLock.current || !assignTo) return;
    const chosen = rows.filter((row) => selected.has(row.login_id));
    const uids = [...new Set(chosen.map((row) => row.user_uid))].filter(
      Boolean,
    );
    if (!uids.length) return;
    const team = teamRoster.names.find((t) => t.uid === assignTo);
    const ok = await confirm({
      title: `Move ${uids.length} ${uids.length === 1 ? "person" : "people"} to ${team?.name ?? "this team"}?`,
      body: (
        <>
          They leave whatever team they are on now. This is refused once anyone
          has claimed a part, because from then on the draw is their work.
        </>
      ),
      confirmLabel: "Move them",
    });
    if (!ok) return;
    bulkLock.current = true;
    setBulkBusy(true);
    setBulkSummary("");
    try {
      const response = await fetch(
        `/api/org/contests/${encodeURIComponent(contestUid)}/team-round/teams/${encodeURIComponent(assignTo)}/members`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ user_uids: uids }),
        },
      );
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          (data as { error?: string } | null)?.error ??
          "Those people could not be moved.";
        setBulkSummary(message);
        return;
      }
      setBulkSummary(`Moved ${uids.length} to ${team?.name ?? "the team"}.`);
      setSelected(new Set());
      await teamRoster.reload();
    } catch {
      setBulkSummary("Those people could not be moved.");
    } finally {
      bulkLock.current = false;
      setBulkBusy(false);
    }
  };

  const exportSelected = () => {
    const chosen = rows.filter((row) => selected.has(row.login_id));
    download(
      `roster-selection-${contestTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${chosen.length}.csv`,
      rosterCsv(chosen),
    );
  };

  const selectedRows = rows.filter((row) => selected.has(row.login_id));
  const emailable = selectedRows.filter(canEmailParticipant).length;
  const revocable = selectedRows.filter((row) => !row.revoked).length;
  const hiddenSelected =
    selected.size -
    visible.reduce(
      (count, row) => count + Number(selected.has(row.login_id)),
      0,
    );
  const selectableVisible = visible.filter(
    (row) => !actions[row.login_id]?.pending,
  );
  const allVisibleSelected =
    selectableVisible.length > 0 &&
    selectableVisible.every((row) => selected.has(row.login_id));
  const someVisibleSelected = selectableVisible.some((row) =>
    selected.has(row.login_id),
  );
  const toggleVisible = () =>
    setSelected((previous) => {
      const next = new Set(previous);
      for (const row of selectableVisible) {
        if (allVisibleSelected) next.delete(row.login_id);
        else next.add(row.login_id);
      }
      return next;
    });

  const credentialLoginId = reissued?.login_id;
  // Opening a profile need not reconcile the entire roster. Filtering,
  // live membership and action changes still rebuild this subtree.
  const tableBody = useMemo(
    () => (
      <tbody className="divide-y divide-slate-100">
        {paged.shown.map((row) => (
          <RosterRow
            key={row.login_id}
            row={row}
            entered={participantEntered(entered, row)}
            pending={actions[row.login_id]?.pending ?? null}
            error={actions[row.login_id]?.error ?? ""}
            unknown={actions[row.login_id]?.unknown ?? false}
            queued={actions[row.login_id]?.queued ?? false}
            reissueLocked={reissueLocked}
            credentialLocked={credentialLoginId === row.login_id}
            selected={selected.has(row.login_id)}
            team={
              teamRoster.any
                ? (teamRoster.byUser.get(row.user_uid) ?? null)
                : undefined
            }
            onSelect={toggleSelected}
            onOpen={setOpenParticipant}
            onSignInCode={offerCodes ? setCodeFor : undefined}
            onAction={rowAction}
          />
        ))}
        {visible.length === 0 && (
          <tr>
            <td
              colSpan={teamRoster.any ? 8 : 7}
              className="px-4 py-10 text-center text-sm text-slate-500"
            >
              Nobody matches that. {rows.length} people are on the roster. Try
              Clear search above to keep the other filters, or Reset all filters
              to see everyone.
            </td>
          </tr>
        )}
      </tbody>
    ),
    [
      paged.shown,
      visible.length,
      entered,
      actions,
      reissueLocked,
      credentialLoginId,
      rowAction,
      setOpenParticipant,
      rows.length,
      selected,
      toggleSelected,
      // Without these the table keeps its first render, so the Team column
      // stays empty for the whole session once the roster arrives late.
      teamRoster.any,
      teamRoster.byUser,
      offerCodes,
    ],
  );

  return (
    <div>
      <ParticipantModal
        handle={openParticipant}
        onClose={() => setOpenParticipant(null)}
        contest={{ uid: contestUid, live: notificationsEnabled }}
      />
      {confirmDialog}
      {codeFor && (
        <SignInCodeDialog
          contestUid={contestUid}
          person={codeFor}
          onClose={closeCode}
        />
      )}
      <CredentialModal
        row={reissued}
        contestTitle={contestTitle}
        onClose={() => {
          if (reissued) pending.current.delete(reissued.login_id);
          setReissued(null);
          reissueLock.current = false;
          setReissueLocked(false);
          onChange();
        }}
      />
      <div
        className="mb-3 flex flex-wrap gap-2"
        aria-label="Roster quick filters"
      >
        {ROSTER_VIEWS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            disabled={key === "not-entered" && !entryLoaded}
            onClick={() => setView(key)}
            className={`min-h-8 rounded-full border px-3 py-1 text-xs disabled:opacity-50 ${view === key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700"}`}
          >
            {label} ·{" "}
            {key === "not-entered" && !entryLoaded ? "…" : viewCounts[key]}
          </button>
        ))}
      </div>
      {view === "attention" && (
        <p className="mb-3 text-xs text-slate-600">
          Active participants with a missing passphrase or failed, bounced or
          complained credential email. Not entering yet is not treated as a
          failure.
        </p>
      )}
      {teamRoster.error && (
        <p role="status" className="mb-2 text-xs text-amber-700">
          {teamRoster.error}
          {teamRoster.any
            ? " Showing the last team list."
            : " Reload to see who is on which team."}
        </p>
      )}
      <div className="mb-2 flex items-center justify-between gap-3 text-xs text-slate-600">
        <span>
          View: {ROSTER_VIEWS.find(([key]) => key === view)?.[1]} · Chip counts
          cover the full roster.
        </span>
        <span className="flex items-center gap-2">
          {teamRoster.any && (
            <>
              <label htmlFor={teamFilterId} className="text-slate-600">
                Team
              </label>
              <select
                id={teamFilterId}
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
                className="min-h-8 rounded border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="">Any team</option>
                <option value="none">On no team</option>
                {teamRoster.names.map((team) => (
                  <option key={team.uid} value={team.uid}>
                    {team.number}. {team.name}
                  </option>
                ))}
              </select>
            </>
          )}
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-8 rounded border px-3"
          >
            Reset all filters
          </button>
        </span>
      </div>
      <RosterFilters
        key={filterKey}
        value={filter}
        onChange={setFilter}
        osOptions={osOptions}
        collegeOptions={collegeOptions}
        showing={visible.length}
        total={rows.length}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <button
          type="button"
          disabled={bulkBusy}
          className="min-h-8 rounded border border-slate-300 px-3 disabled:opacity-50"
          onClick={() =>
            setSelected(
              (previous) =>
                new Set([
                  ...previous,
                  ...visible
                    .filter(canEmailParticipant)
                    .filter(
                      (row) =>
                        !pending.current.has(row.login_id) &&
                        !acceptedEmails.current.has(row.login_id) &&
                        !unknownEmails.current.has(row.login_id),
                    )
                    .map((row) => row.login_id),
                ]),
            )
          }
        >
          Select eligible shown
        </button>
        <span>
          {selected.size} selected
          {hiddenSelected > 0 ? ` · ${hiddenSelected} hidden by filters` : ""}
          {selected.size > 0
            ? ` · ${emailable} can be emailed · ${revocable} can be revoked`
            : ""}
        </span>
        <button
          type="button"
          disabled={bulkBusy || selected.size === 0}
          onClick={() => setSelected(new Set())}
          className="min-h-8 rounded px-2 underline disabled:opacity-50"
        >
          Clear selection
        </button>
        <button
          type="button"
          disabled={bulkBusy || selected.size === 0}
          onClick={() => void emailSelected()}
          className="min-h-8 rounded bg-slate-900 px-3 font-medium text-white disabled:opacity-50"
        >
          {bulkBusy ? "Queueing selected…" : "Email selected"}
        </button>
        <button
          type="button"
          disabled={bulkBusy || revocable === 0}
          onClick={() => void revokeSelected()}
          className="min-h-8 rounded border border-red-300 px-3 font-medium text-red-700 disabled:opacity-50"
        >
          Revoke selected
        </button>
        <button
          type="button"
          disabled={selected.size === 0}
          onClick={exportSelected}
          className="min-h-8 rounded border border-slate-300 px-3 disabled:opacity-50"
        >
          Export selected
        </button>
        {teamRoster.any && (
          <span className="flex items-center gap-1.5">
            <label htmlFor={assignId} className="sr-only">
              Team to move the selection to
            </label>
            <select
              id={assignId}
              value={assignTo}
              disabled={bulkBusy || selected.size === 0}
              onChange={(e) => setAssignTo(e.target.value)}
              className="min-h-8 rounded border border-slate-300 bg-white px-2 text-sm disabled:opacity-50"
            >
              <option value="">Move to team…</option>
              {teamRoster.names.map((team) => (
                <option key={team.uid} value={team.uid}>
                  {team.number}. {team.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={bulkBusy || selected.size === 0 || !assignTo}
              onClick={() => void assignSelected()}
              className="min-h-8 rounded bg-slate-900 px-3 font-medium text-white disabled:opacity-50"
            >
              Move
            </button>
          </span>
        )}
        {bulkSummary && (
          <p role="status" className="w-full">
            {bulkSummary}
          </p>
        )}
      </div>
      <RowPager
        paged={paged}
        label="Roster"
        note="Search, filters and the select-all controls cover every page."
      />
      {tableOverflows && (
        <p id={overflowHintId} className="mb-2 text-xs text-slate-600">
          Scroll the table sideways to see more columns.
        </p>
      )}
      <div
        ref={tableScroll}
        role="region"
        aria-label="Participant roster"
        aria-describedby={tableOverflows ? overflowHintId : undefined}
        tabIndex={tableOverflows ? 0 : undefined}
        className="overflow-x-auto rounded-xl border border-slate-200 bg-white"
      >
        <table
          className="w-full min-w-[1120px] table-fixed text-sm"
          aria-label="Contest participants"
        >
          <colgroup>
            <col className="w-[28px] [@media(pointer:coarse)]:w-[44px]" />
            <col className="w-[16%]" />
            <col className="w-[18%]" />
            <col className="w-[10%]" />
            <col />
            <col className="w-[224px]" />
            <col className="w-[200px]" />
          </colgroup>
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="p-0">
                <label className="flex min-h-[24px] min-w-[24px] items-center justify-center [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]">
                  <input
                    type="checkbox"
                    aria-label={`Select all ${selectableVisible.length} shown`}
                    checked={allVisibleSelected}
                    disabled={bulkBusy || selectableVisible.length === 0}
                    ref={(el) => {
                      if (el)
                        el.indeterminate =
                          someVisibleSelected && !allVisibleSelected;
                    }}
                    onChange={toggleVisible}
                    className="h-4 w-4 accent-slate-900"
                  />
                </label>
              </th>
              <th className="px-4 py-2.5">Name</th>
              <th className="px-4 py-2.5">Handle</th>
              {teamRoster.any && <th className="px-4 py-2.5">Team</th>}
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">Email</th>
              <th className="px-4 py-2.5">Credential email</th>
              <th
                scope="col"
                className="px-4 py-2.5 text-right sm:sticky sm:right-0 sm:z-10 sm:border-l sm:border-slate-200 sm:bg-slate-50"
              >
                Actions
              </th>
            </tr>
          </thead>
          {tableBody}
        </table>
      </div>
      <RowPager paged={paged} label="Roster, below the table" />
    </div>
  );
});

function canEmailParticipant(row: Participant) {
  return (
    Boolean(row.email) &&
    !row.revoked &&
    (row.mail_status === "" || row.mail_status === "bounced")
  );
}

type RowAction = "revoke" | "restore" | "credentials" | "reemail";
type RowActionState = {
  pending: RowAction | null;
  error: string;
  queued: boolean;
  unknown: boolean;
};

type RowTeam = {
  uid: string;
  name: string;
  number: number;
  part_label: string | null;
};

/** Compared by value: every team read builds new objects. undefined (no teams in
 * this contest) and null (this person has none) draw different cells. */
function sameTeam(a?: RowTeam | null, b?: RowTeam | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.uid === b.uid &&
    a.name === b.name &&
    a.number === b.number &&
    a.part_label === b.part_label
  );
}

const RosterRow = memo(
  function RosterRow({
    row,
    entered,
    pending,
    error,
    queued,
    unknown,
    reissueLocked,
    credentialLocked,
    selected,
    team,
    onSelect,
    onOpen,
    onSignInCode,
    onAction,
  }: {
    row: Participant;
    entered: boolean;
    pending: RowAction | null;
    error: string;
    queued: boolean;
    unknown: boolean;
    reissueLocked: boolean;
    credentialLocked: boolean;
    selected: boolean;
    /** undefined when the contest has no teams, null when this person has none. */
    team?: RowTeam | null;
    onSelect: (loginId: string) => void;
    onOpen: (uid: string) => void;
    onSignInCode?: (row: Participant) => void;
    onAction: (loginId: string, action: RowAction) => void;
  }) {
    return (
      <tr>
        <td className="p-0">
          <label className="flex min-h-[24px] min-w-[24px] items-center justify-center [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]">
            <input
              type="checkbox"
              aria-label={`Select ${row.display_name} (${row.login_id})`}
              checked={selected}
              disabled={!selected && (pending !== null || credentialLocked)}
              onChange={() => onSelect(row.login_id)}
              className="h-4 w-4 accent-slate-900"
            />
          </label>
        </td>
        <td className="px-4 py-2.5 text-slate-700">
          {/* The profile is reachable from the Students directory but
            not from here, which is the screen staff are actually on
            when a name comes up mid-contest. Linked by uid rather
            than handle: this row carries the uid, and the profile
            route resolves either. */}
          <button
            type="button"
            onClick={() => onOpen(row.user_uid)}
            className={`min-h-[24px] break-words text-left font-medium hover:underline [@media(pointer:coarse)]:min-h-[44px] ${entered ? "text-emerald-700" : "text-slate-900"}`}
          >
            {row.display_name}
            {entered && (
              <span className="ml-2 inline-block text-xs font-normal text-emerald-700">
                Entered
              </span>
            )}
          </button>
        </td>
        <td className="break-words px-4 py-2.5 font-mono text-xs text-slate-700">
          {row.login_id}
          <span className="text-slate-400">@access</span>
        </td>
        {team !== undefined && (
          <td className="whitespace-nowrap px-4 py-2.5 text-sm">
            {team ? (
              <>
                <span className="font-medium text-slate-900">{team.name}</span>
                <span className="ml-1.5 text-xs text-slate-400">
                  #{team.number}
                </span>
                {team.part_label && (
                  <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                    part {team.part_label}
                  </span>
                )}
              </>
            ) : (
              <span className="text-xs text-amber-700">no team</span>
            )}
          </td>
        )}
        <td className="px-4 py-2.5">
          {row.revoked ? (
            <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
              revoked
            </span>
          ) : row.last_login_at ? (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">
              signed in
            </span>
          ) : !row.has_passphrase ? (
            <span
              title="Issued, but no passphrase yet. Sending the credential email or reissuing a slip gives them one."
              className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs text-amber-700"
            >
              no passphrase
            </span>
          ) : (
            <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-500">
              not yet used
            </span>
          )}
        </td>
        <td
          className="break-words px-4 py-2.5 text-xs text-slate-600"
          title={row.email || undefined}
        >
          {row.email || <span className="text-slate-400">no email</span>}
        </td>
        <td className="px-4 py-2.5">
          {row.email && (
            <div className="flex items-center justify-between gap-2">
              <MailPill status={row.mail_status || "unsent"} />
              {(row.mail_status === "" || row.mail_status === "bounced") && (
                <button
                  type="button"
                  onClick={() => void onAction(row.login_id, "reemail")}
                  disabled={
                    pending !== null ||
                    credentialLocked ||
                    row.revoked ||
                    (queued && row.mail_status !== "bounced" && !unknown)
                  }
                  title={
                    row.revoked
                      ? "Restore this login before emailing credentials"
                      : unknown || (queued && row.mail_status === "bounced")
                        ? "Review the previous request before deliberately retrying; another email may still arrive"
                        : queued
                          ? "Email accepted into the queue; delivery is not yet confirmed"
                          : "Queue a fresh credential email"
                  }
                  className="inline-flex min-h-8 w-[108px] items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 disabled:opacity-50 [@media(pointer:coarse)]:min-h-[44px]"
                >
                  {pending === "reemail" ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-3.5 w-3.5 motion-safe:animate-spin"
                    />
                  ) : queued ? (
                    <Check
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-emerald-600"
                    />
                  ) : (
                    <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {pending === "reemail"
                    ? "Queueing…"
                    : unknown || (queued && row.mail_status === "bounced")
                      ? "Review retry"
                      : queued
                        ? "Queued"
                        : row.mail_status === "bounced"
                          ? "Resend email"
                          : "Send email"}
                </button>
              )}
            </div>
          )}
          {unknown && (
            <p className="mt-1 text-xs text-amber-800">
              Email outcome unknown. Check status before using Review retry; the
              previous email may still arrive.
            </p>
          )}
        </td>
        <td className="px-4 py-2.5 sm:sticky sm:right-0 sm:border-l sm:border-slate-200 sm:bg-white">
          <div className="flex flex-wrap justify-end gap-x-1">
            <button
              type="button"
              onClick={() => onAction(row.login_id, "credentials")}
              disabled={pending !== null || credentialLocked || reissueLocked}
              title="Show the existing password without changing it"
              className="inline-flex min-h-8 items-center gap-1.5 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]"
            >
              {pending === "credentials" ? (
                <Loader2
                  aria-hidden="true"
                  className="h-3.5 w-3.5 motion-safe:animate-spin"
                />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              Show Credentials
            </button>
            {onSignInCode && <button
              type="button"
              onClick={() => onSignInCode(row)}
              disabled={row.revoked}
              title={
                row.revoked
                  ? "Restore this login before creating a sign-in code"
                  : "Create a one-time code to read out when their email is not arriving"
              }
              className="inline-flex min-h-8 items-center gap-1.5 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]"
            >
              <LogIn aria-hidden="true" className="h-3.5 w-3.5" />
              Sign-in code
            </button>}
            {row.revoked ? (
              <button
                type="button"
                onClick={() => onAction(row.login_id, "restore")}
                disabled={pending !== null || credentialLocked}
                title="Restore this login across all their contests"
                className="inline-flex min-h-8 items-center gap-1.5 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]"
              >
                {pending === "restore" ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 motion-safe:animate-spin"
                  />
                ) : (
                  <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                {pending === "restore" ? "Restoring…" : "Undo revoke"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onAction(row.login_id, "revoke")}
                disabled={pending !== null || credentialLocked}
                title="Disable this login. The record is kept."
                className="inline-flex min-h-8 items-center gap-1.5 rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]"
              >
                <Ban className="h-3.5 w-3.5" />
                Revoke
              </button>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-1 break-words text-xs text-red-700">
              {error}
            </p>
          )}
        </td>
      </tr>
    );
  },
  (previous, next) =>
    previous.selected === next.selected &&
    previous.onSelect === next.onSelect &&
    previous.entered === next.entered &&
    previous.pending === next.pending &&
    previous.error === next.error &&
    previous.queued === next.queued &&
    previous.unknown === next.unknown &&
    previous.reissueLocked === next.reissueLocked &&
    previous.credentialLocked === next.credentialLocked &&
    sameTeam(previous.team, next.team) &&
    previous.onOpen === next.onOpen &&
    previous.onSignInCode === next.onSignInCode &&
    previous.onAction === next.onAction &&
    // Roster refreshes deserialize new objects. Compare every primitive field,
    // not object identity, so a one-person update does not repaint all rows.
    (previous.row === next.row ||
      (Object.keys(previous.row).length === Object.keys(next.row).length &&
        (Object.keys(previous.row) as (keyof Participant)[]).every(
          (key) =>
            Object.prototype.hasOwnProperty.call(next.row, key) &&
            previous.row[key] === next.row[key],
        ))),
);

const MAIL_PILL: Record<string, string> = {
  unsent: "border-amber-200 bg-amber-50 text-amber-700",
  queued: "border-slate-200 bg-white text-slate-500",
  sending: "border-sky-200 bg-sky-50 text-sky-700",
  sent: "border-emerald-200 bg-emerald-50 text-emerald-700",
  failed: "border-red-200 bg-red-50 text-red-700",
  bounced: "border-red-200 bg-red-50 text-red-700",
  complained: "border-red-300 bg-red-100 text-red-800",
};

function MailPill({ status }: { status: string }) {
  return (
    <span
      title={`Credential email: ${status}`}
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] ${MAIL_PILL[status] ?? MAIL_PILL.queued}`}
    >
      <Mail className="h-3 w-3" />
      {status}
    </span>
  );
}

function CredentialModal({
  row,
  contestTitle,
  onClose,
}: {
  row: IssuedCredential | null;
  contestTitle: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copyButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!row) return;
    setCopied(false);
    copyButtonRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [row]);

  useEffect(() => {
    if (!row) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [copied, onClose, row]);

  if (!row) return null;

  async function copyCredential() {
    try {
      await navigator.clipboard.writeText(
        credentialMessage(row!, contestTitle),
      );
      setCopied(true);
    } catch {
      // Keep the credential visible so it can still be selected manually.
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 sm:p-6"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reissued-credential-title"
        className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2
              id="reissued-credential-title"
              className="text-base font-semibold text-slate-900"
            >
              Credentials for {row.display_name}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              The same login and password work for every contest this person is
              registered for.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          <div className="rounded-xl bg-slate-950 p-4 text-sm text-white">
            <p className="text-slate-400">Login ID</p>
            <p className="mt-1 select-all font-mono text-base">
              {row.login_id}@access
            </p>
            <p className="mt-4 text-slate-400">Password</p>
            <p className="mt-1 select-all font-mono text-base font-semibold">
              {row.password}
            </p>
          </div>

          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            You can show these credentials again whenever needed.
          </div>

          <div className="mt-5 flex items-center justify-end gap-2">
            <button
              ref={copyButtonRef}
              type="button"
              onClick={() => void copyCredential()}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-300" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied ? "Message copied" : "Copy message"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:border-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Issue, then send — two buttons, on purpose.
 *
 * Issue is instant and only writes rows: everyone on the roster without a
 * credential gets one, and pressing it again after adding fifty more people
 * does the right thing. Send queues the credential email; the passphrase is
 * made at the moment each one goes out. Separating them lets a roster be
 * built and checked weeks early and the emails released on the day.
 */
function CredentialMail({
  contestUid,
  onChange,
}: {
  contestUid: string;
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<CredentialPlan | null>(null);
  const [includeHolders, setIncludeHolders] = useState(false);
  const [busy, setBusy] = useState<"issue" | "send" | null>(null);
  const [error, setError] = useState("");
  const [queued, setQueued] = useState<QueuedBatch | null>(null);
  const [dialog, confirm] = useConfirm();
  const revoked = plan?.revoked ?? 0;

  const loadPlan = useCallback(async () => {
    try {
      setPlan(
        await json<CredentialPlan>(
          await fetch(`/api/org/contests/${contestUid}/credentials`, {
            cache: "no-store",
          }),
        ),
      );
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load.");
    }
  }, [contestUid]);

  useEffect(() => {
    if (open) void loadPlan();
  }, [open, loadPlan]);

  async function issue() {
    setBusy("issue");
    setError("");
    try {
      await json(
        await fetch(
          `/api/org/contests/${contestUid}/credentials?action=issue`,
          { method: "POST" },
        ),
      );
      await loadPlan();
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not issue.");
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    const count =
      (plan?.ready ?? 0) + (includeHolders ? (plan?.holders ?? 0) : 0);
    const ok = await confirm({
      title: `Email credentials to ${count} ${count === 1 ? "person" : "people"}?`,
      body: (
        <>
          <p>
            Each gets their login and password by email. Emails are queued;
            delivery shows per row.
          </p>
          {includeHolders && (
            <p className="font-medium text-red-700">
              This includes {plan?.holders} who already hold a password. Theirs
              is replaced: slips or earlier emails stop working.
            </p>
          )}
        </>
      ),
      confirmLabel: `Email ${count} ${count === 1 ? "person" : "people"}`,
      danger: includeHolders,
    });
    if (!ok) return;
    setBusy("send");
    setError("");
    try {
      const batch = await json<QueuedBatch>(
        await fetch(`/api/org/contests/${contestUid}/credentials?action=send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ include_holders: includeHolders }),
        }),
      );
      setQueued(batch);
      await loadPlan();
      onChange();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not queue the send.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition hover:border-slate-900"
      >
        <Mail className="h-4 w-4" />
        Credentials by email
      </button>

      {open && (
        <div className="absolute left-0 z-10 mt-2 w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
          {plan === null ? (
            <SkeletonTable rows={3} bare />
          ) : queued ? (
            <div>
              <p className="text-sm font-medium text-slate-900">
                Queued {queued.total} email{queued.total === 1 ? "" : "s"}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                They go out at about ten a second. Each person&apos;s row on the
                roster shows when theirs was sent, and the send itself is on the{" "}
                <Link href="/org/mails" className="underline">
                  Mails
                </Link>{" "}
                page.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQueued(null);
                  setOpen(false);
                }}
                className="mt-3 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
              >
                Done
              </button>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <div>
                <p className="font-medium text-slate-900">1. Issue</p>
                <p className="text-slate-600">
                  {plan.no_credential === 0
                    ? "No new credentials to issue."
                    : plan.revoked === undefined
                      ? "The server needs an update before this panel can distinguish missing credentials from revoked logins."
                      : `${plan.no_credential} on the roster ${plan.no_credential === 1 ? "has" : "have"} no credential yet.`}
                </p>
                {revoked > 0 && (
                  <p className="mt-1 text-slate-600">
                    {revoked} {revoked === 1 ? "login is" : "logins are"}{" "}
                    revoked. Use <strong>Undo revoke</strong> on a roster row
                    only if you intend to restore that login across all
                    contests.
                  </p>
                )}
                {plan.revoked !== undefined && plan.no_credential > 0 && (
                  <button
                    type="button"
                    onClick={issue}
                    disabled={busy !== null}
                    className="mt-2 inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:border-slate-900 disabled:opacity-40"
                  >
                    {busy === "issue" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <KeyRound className="h-4 w-4" />
                    )}
                    Issue {plan.no_credential}
                  </button>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3">
                <p className="font-medium text-slate-900">2. Send</p>
                <ul className="mt-1 space-y-0.5 text-slate-600">
                  <li>
                    <strong className="text-slate-900">{plan.ready}</strong>{" "}
                    ready — credential, no passphrase yet, has an email
                  </li>
                  {plan.holders > 0 && (
                    <li title={plan.holder_names.join(", ")}>
                      <strong className="text-slate-900">{plan.holders}</strong>{" "}
                      already hold a passphrase (slip or earlier email)
                    </li>
                  )}
                  {plan.no_email > 0 && (
                    <li
                      title={plan.no_email_names.join(", ")}
                      className="text-amber-700"
                    >
                      <strong>{plan.no_email}</strong> have no email — print
                      slips for them
                    </li>
                  )}
                </ul>
                {plan.holders > 0 && (
                  <label className="mt-2 flex items-start gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={includeHolders}
                      onChange={(e) => setIncludeHolders(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      Also send to the {plan.holders} who already hold one.{" "}
                      Sends the same saved passphrase. Existing slips and emails
                      remain valid.
                    </span>
                  </label>
                )}
                <button
                  type="button"
                  onClick={send}
                  disabled={
                    busy !== null ||
                    plan.ready + (includeHolders ? plan.holders : 0) === 0
                  }
                  className="mt-2 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
                >
                  {busy === "send" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Mail className="h-4 w-4" />
                  )}
                  Send to {plan.ready + (includeHolders ? plan.holders : 0)}
                </button>
              </div>

              {error && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {dialog}
    </div>
  );
}
