"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  Copy,
  Check,
  Plus,
  Activity,
  Send,
  Loader2,
  CalendarClock,
  Trophy,
  RefreshCw,
  Download,
  Megaphone,
  Pencil,
} from "lucide-react";
import type {
  Contest,
  ContestProblem,
  ContestSubmission,
  Problem,
} from "@/lib/orgTypes";
import { ContestProblemModal } from "./ContestProblemModal";
import { formatWhen, relativeWhen, statusClass } from "@/lib/orgTypes";
import { verdictClassLight } from "@/lib/contestTypes";
import { invalidate } from "@/lib/client/useApiQuery";
import {
  orgSignedOut,
  reportOrgResponse,
  startOrgPolling,
} from "@/lib/client/orgPolling";
import {
  CONTEST_STATUS_POLL_MS,
  contestStatusRefreshDelay,
} from "@/lib/client/contestStatus";
import {
  NO_EDITS,
  plannedWindow,
  toLocalInput,
  windowEffect,
  type WindowEdits,
} from "@/lib/client/contestWindow";
import { useOrgRole } from "@/lib/client/useOrgRole";
import {
  followRejudges,
  progressText,
  startedText,
  type RejudgeProgress,
  type RejudgeStarted,
} from "@/lib/client/rejudges.ts";
import { personUserUid } from "@/lib/client/personPanel";
import { OrgTabPanel, OrgTabs } from "./OrgTabs";
import { ContestNotifications } from "./ContestNotifications";
import { useConfirm } from "./ConfirmDialog";
import { RemoveButton } from "./RemoveButton";
import {
  ParticipantModal,
  preloadParticipantProfile,
} from "./ParticipantModal";
import { LiveStatusStrip, WaitingOnStaffBadge } from "./LiveStatusStrip";
import {
  ContestReadProvider,
  useContestReadStore,
} from "@/lib/client/useContestRead";
import {
  equivalentJson,
  type ContestReadResource,
} from "@/lib/client/contestReads";
import { ContestOverview } from "./ContestOverview";
import { ContestFormatFields, type ContestFormat } from "./ContestFormatFields";
import { ContestProblemEditor, limitValue } from "./ContestProblemEditor";
import { StatusChip } from "./CpVersionStatus";
import { FreezeSettings } from "./FreezeSettings";
import { penaltyProblem } from "@/lib/client/contestSettings.ts";
import {
  READINESS_TEXT,
  notReady,
  readinessOf,
} from "@/lib/client/problemReadiness.ts";
import { SCORING_MODES, type ScoringMode } from "@/lib/orgTypes";
import { MainButton } from "./MainButton";

const loadTeamRound = () => import("./TeamRoundPanel");
const TeamRoundPanel = dynamic(
  () => loadTeamRound().then((m) => m.TeamRoundPanel),
  { loading: LoadingPanel },
);

const loadParticipants = () => import("./ParticipantsPanel");
const loadLeaderboard = () => import("./LeaderboardPanel");
const loadAnalytics = () => import("./AnalyticsPanel");
const loadInvigilation = () => import("./InvigilationPanel");
const loadJudging = () => import("./ContestJudging");

function LoadingPanel() {
  return (
    <p role="status" className="py-6 text-sm text-slate-500">
      Loading panel…
    </p>
  );
}

const ParticipantsPanel = dynamic(
  () => loadParticipants().then((m) => m.ParticipantsPanel),
  { loading: LoadingPanel },
);
const LeaderboardPanel = dynamic(
  () => loadLeaderboard().then((m) => m.LeaderboardPanel),
  { loading: LoadingPanel },
);
const AnalyticsPanel = dynamic(
  () => loadAnalytics().then((m) => m.AnalyticsPanel),
  { loading: LoadingPanel },
);
// Loaded on demand: most visits to a contest never issue an announcement,
// and the one that does is not in a hurry for a few kilobytes.
const IssueAnnouncementModal = dynamic(() =>
  import("./IssueAnnouncementModal").then((m) => m.IssueAnnouncementModal),
);
const InvigilationPanel = dynamic(
  () => loadInvigilation().then((m) => m.InvigilationPanel),
  { loading: LoadingPanel },
);
const ContestJudging = dynamic(
  () => loadJudging().then((m) => m.ContestJudging),
  { loading: LoadingPanel },
);

function preloadTab(tab: Tab) {
  const loaders: Partial<Record<Tab, () => Promise<unknown>>> = {
    "team-round": loadTeamRound,
    participants: loadParticipants,
    leaderboard: loadLeaderboard,
    analytics: loadAnalytics,
    invigilation: loadInvigilation,
    judging: loadJudging,
  };
  const load = loaders[tab];
  // Speculative loading must not turn a network failure into an unhandled
  // rejection. Opening the panel still uses Next's normal loading path.
  if (load) void load().catch(() => {});
}

const TABS = [
  "overview",
  "problems",
  "team-round",
  "participants",
  "leaderboard",
  "analytics",
  "submissions",
  "invigilation",
  "judging",
] as const;

type Tab = (typeof TABS)[number];

/** A fragment is whatever someone typed, so anything unrecognised falls back
 *  rather than rendering an empty console. */
function tabFromHash(hash: string): Tab | null {
  const name = hash.replace(/^#/, "");
  return (TABS as readonly string[]).includes(name) ? (name as Tab) : null;
}

/** Where a contest opens when the link names no tab: what matters at that stage. */
function defaultTab(status: Contest["status"]): Tab {
  return status === "running"
    ? "overview"
    : status === "ended" || status === "archived"
      ? "leaderboard"
      : "problems";
}

/** How many rows the submissions table holds. The contest may hold far more. */
const SUBMISSION_PAGE = 200;

/** Counts over every submission, from the API rather than from the page. */
type SubmissionSummary = {
  total: number;
  pending: number;
  verdicts: Record<string, number>;
};

async function json<T>(res: Response): Promise<T> {
  reportOrgResponse(res.status);
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error((data as { error?: string }).error ?? "Request failed.");
  return data as T;
}

// A stalled proxy/body must release the shared flight so the next poll can retry.
const READ_TIMEOUT = new Error("Request timed out. Please retry.");
function readCancelled(controller: AbortController) {
  return controller.signal.aborted && controller.signal.reason !== READ_TIMEOUT;
}
async function readConsoleJson<T>(
  url: string,
  controller: AbortController,
  onAccessLost?: () => void,
): Promise<T> {
  const aborted = new Promise<never>((_, reject) => {
    controller.signal.addEventListener(
      "abort",
      () => reject(controller.signal.reason),
      { once: true },
    );
  });
  const timer = setTimeout(() => controller.abort(READ_TIMEOUT), 15_000);
  try {
    const response = await Promise.race([
      fetch(url, { cache: "no-store", signal: controller.signal }),
      aborted,
    ]);
    if (!controller.signal.aborted) reportOrgResponse(response.status);
    if (response.status === 401 || response.status === 403) onAccessLost?.();
    const data = await Promise.race([response.json(), aborted]);
    if (!response.ok) throw new Error(data?.error ?? "Request failed.");
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

// Judging usually settles in seconds, so poll quickly while anything is
// pending and back right off when nothing is. A setter watching an idle
// contest should not generate steady load for hours.
const POLL_BUSY_MS = 2_000;
const POLL_IDLE_MS = 20_000;
/** Past this many submissions the queue is never empty, so "busy" would mean
 *  a whole-contest count every two seconds from every open console. */
const LARGE_CONTEST_SUBMISSIONS = 2_000;
const POLL_BUSY_LARGE_MS = 10_000;

export function ContestConsole({ contestUid }: { contestUid: string }) {
  return (
    <ContestReadProvider key={contestUid} contestUid={contestUid}>
      <ContestContent contestUid={contestUid} />
    </ContestReadProvider>
  );
}

function ContestContent({ contestUid }: { contestUid: string }) {
  const readStore = useContestReadStore();
  const [sessionReset, setSessionReset] = useState(false);
  const suspended = useRef(false);
  const prepareTab = useCallback(
    (next: Tab, navigation = false) => {
      if (suspended.current) return;
      preloadTab(next);
      const resources: ContestReadResource[] =
        next === "participants"
          ? ["participants"]
          : next === "leaderboard"
            ? ["scoreboard", "participants"]
            : next === "analytics"
              ? ["analytics"]
              : [];
      if (navigation) readStore.navigate(resources);
      else
        resources.forEach((resource) => {
          void readStore.prefetch(resource);
        });
    },
    [readStore],
  );
  const [contest, setContest] = useState<Contest | null>(null);
  const [submissions, setSubmissions] = useState<ContestSubmission[] | null>(
    null,
  );
  // Runs and submissions are two lists, never one. A run is unscored
  // feedback a contestant fired at their own code; a submission is what
  // they stood behind. Mixing them reads as a judging queue gone mad.
  const [feed, setFeed] = useState<"submissions" | "runs">("submissions");
  const [submissionError, setSubmissionError] = useState("");
  const [submissionsRefreshing, setSubmissionsRefreshing] = useState(false);
  const [summary, setSummary] = useState<SubmissionSummary | null>(null);
  const [announcing, setAnnouncing] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [error, setError] = useState("");
  const [tab, setTabState] = useState<Tab>("problems");
  const { role, known } = useOrgRole();
  const visibleTabs: readonly Tab[] =
    contest?.status === "running"
      ? TABS
      : TABS.filter((item) => item !== "overview");
  const notificationsEnabled =
    Boolean(contest) &&
    known &&
    [
      "owner",
      "admin",
      "problemsetter",
      "contest_manager",
      "judge_manager",
    ].includes(role ?? "");
  const canAnnounce =
    notificationsEnabled ||
    (role === "intern" && Boolean(contest?.is_practice));
  const canReadContestStats = canAnnounce;

  // The tab lives in the URL fragment, so reloading keeps you where you
  // were. It was React state alone: Ctrl+R on the Leaderboard dropped you
  // back on Problems, which during a live contest is the one moment someone
  // reloads most. It also makes a tab linkable, which an invigilator asking
  // "look at the leaderboard" could not do before.
  //
  // Adopted after mount rather than in the initial state: the server has no
  // fragment, and reading one during render is a hydration mismatch.
  useEffect(() => {
    const read = () => {
      const named = tabFromHash(window.location.hash);
      explicitTab.current = named !== null;
      const selected = named ?? "problems";
      // Each read authenticates independently; begin alongside metadata so
      // chunk loading and contest details are not prerequisites to data.
      prepareTab(selected, true);
      setTabState(selected);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [prepareTab]);

  // No tab in the link: once the status is known, open where that stage needs you.
  const explicitTab = useRef(false);
  const defaulted = useRef(false);
  useEffect(() => {
    if (!contest || defaulted.current) return;
    defaulted.current = true;
    if (explicitTab.current) return;
    const next = defaultTab(contest.status);
    if (next === "problems") return;
    prepareTab(next, true);
    setTabState(next);
    window.history.replaceState(window.history.state, "", `#${next}`);
  }, [contest, prepareTab]);

  // Visited tabs stay mounted (hidden), so switching keeps filters, selection,
  // open dialogs and running jobs such as a bulk email send.
  const [visited, setVisited] = useState<ReadonlySet<Tab>>(() => new Set());
  useEffect(() => {
    setVisited((previous) =>
      previous.has(tab) ? previous : new Set(previous).add(tab),
    );
  }, [tab]);

  const tabsId = useId();
  const panel = (value: Tab, content: React.ReactNode, keepMounted = false) =>
    visibleTabs.includes(value) && (
      <OrgTabPanel id={tabsId} value={value} active={tab}>
        {(tab === value || (keepMounted && visited.has(value))) && content}
      </OrgTabPanel>
    );

  // replaceState, not push: Back should leave the contest the way it
  // arrived, not walk backwards through every tab that was glanced at.
  const setTab = useCallback(
    (next: Tab) => {
      prepareTab(next, true);
      setTabState(next);
      window.history.replaceState(window.history.state, "", `#${next}`);
    },
    [prepareTab],
  );

  const mounted = useRef(true);
  const onContestRead = useRef<(data: Contest) => void>(() => {});
  const contestFlight = useRef<{
    controller: AbortController;
    promise: Promise<boolean | void>;
  } | null>(null);
  const submissionFlight = useRef<{
    controller: AbortController;
    promise: Promise<boolean | void>;
  } | null>(null);
  const summaryFlight = useRef<{
    controller: AbortController;
    promise: Promise<boolean | void>;
  } | null>(null);
  useEffect(() => {
    mounted.current = true;
    const reset = () => {
      suspended.current = true;
      contestFlight.current?.controller.abort();
      submissionFlight.current?.controller.abort();
      summaryFlight.current?.controller.abort();
      setContest(null);
      setSubmissions(null);
      setSummary(null);
      setSessionReset(true);
    };
    window.addEventListener("ams:org-session-reset", reset);
    return () => {
      window.removeEventListener("ams:org-session-reset", reset);
      mounted.current = false;
      contestFlight.current?.controller.abort();
      submissionFlight.current?.controller.abort();
      summaryFlight.current?.controller.abort();
    };
  }, []);

  const loadContest = useCallback(
    (force = false): Promise<boolean | void> => {
      if (suspended.current) return Promise.resolve();
      if (
        contestFlight.current &&
        !contestFlight.current.controller.signal.aborted
      ) {
        if (!force) return contestFlight.current.promise;
        contestFlight.current.controller.abort();
      }
      const controller = new AbortController();
      const promise = (async () => {
        try {
          const data = await readConsoleJson<Contest>(
            `/api/org/contests/${encodeURIComponent(contestUid)}`,
            controller,
            () => {
              if (mounted.current && !readCancelled(controller))
                setContest(null);
            },
          );
          if (!mounted.current || readCancelled(controller)) return;
          if (
            !data ||
            typeof data.status !== "string" ||
            !Array.isArray(data.problems)
          )
            throw new Error("Invalid contest response.");
          onContestRead.current(data);
          setContest((previous) =>
            equivalentJson(previous, data) ? previous : data,
          );
          setError("");
        } catch (err) {
          if (!mounted.current || readCancelled(controller)) return;
          setError(
            err instanceof Error ? err.message : "Could not load the contest.",
          );
          return false;
        } finally {
          if (contestFlight.current?.controller === controller)
            contestFlight.current = null;
        }
      })();
      contestFlight.current = { controller, promise };
      return promise;
    },
    [contestUid],
  );

  const refreshContestAfterWrite = useCallback(() => {
    readStore.invalidate("scoreboard");
    readStore.invalidate("analytics");
    invalidate("/api/org/contests");
    return loadContest(true);
  }, [readStore, loadContest]);

  // Counts remain live on every tab; the heavy table is read only when open.
  // These requests settle independently so a slow summary cannot hide rows.
  const loadSummary = useCallback(
    (force = false): Promise<boolean | void> => {
      if (suspended.current) return Promise.resolve();
      if (
        summaryFlight.current &&
        !summaryFlight.current.controller.signal.aborted
      ) {
        if (!force) return summaryFlight.current.promise;
        summaryFlight.current.controller.abort();
      }
      const controller = new AbortController();
      const promise = (async () => {
        try {
          const totals = await readConsoleJson<SubmissionSummary>(
            `/api/org/contests/${contestUid}/submissions/summary`,
            controller,
            () => {
              if (mounted.current && !readCancelled(controller))
                setSummary(null);
            },
          );
          if (
            !totals ||
            !Number.isFinite(totals.total) ||
            !Number.isFinite(totals.pending) ||
            !totals.verdicts ||
            typeof totals.verdicts !== "object" ||
            Array.isArray(totals.verdicts) ||
            Object.values(totals.verdicts).some(
              (value) => !Number.isFinite(value),
            )
          )
            throw new Error("Invalid submission totals response.");
          if (mounted.current && !controller.signal.aborted) {
            setSummary(totals);
            setSummaryError("");
          }
        } catch {
          // Older APIs may not serve totals. Only the visible table can supply
          // fallback counts; never fetch a hidden page just to count its rows.
          if (mounted.current && !readCancelled(controller))
            setSummaryError("Submission totals could not refresh.");
          return false;
        }
      })();
      summaryFlight.current = { controller, promise };
      void promise.finally(() => {
        if (summaryFlight.current?.controller === controller)
          summaryFlight.current = null;
      });
      return promise;
    },
    [contestUid],
  );

  const loadSubmissions = useCallback(
    (force = false): Promise<boolean | void> => {
      if (suspended.current) return Promise.resolve();
      if (
        submissionFlight.current &&
        !submissionFlight.current.controller.signal.aborted
      ) {
        if (!force) return submissionFlight.current.promise;
        submissionFlight.current.controller.abort();
      }
      const controller = new AbortController();
      setSubmissionsRefreshing(true);
      const promise = (async () => {
        try {
          const page = await readConsoleJson<ContestSubmission[]>(
            `/api/org/contests/${contestUid}/submissions?limit=${SUBMISSION_PAGE}&fields=table` +
              (feed === "runs" ? "&mode=run" : ""),
            controller,
            () => {
              if (mounted.current && !readCancelled(controller))
                setSubmissions(null);
            },
          );
          if (!Array.isArray(page))
            throw new Error("Invalid submissions response.");
          if (!mounted.current || readCancelled(controller)) return;
          setSubmissions(page);
          setSubmissionError("");
        } catch (err) {
          if (!mounted.current || readCancelled(controller)) return;
          setSubmissionError(
            err instanceof Error ? err.message : "Could not load submissions.",
          );
          return false;
        } finally {
          if (mounted.current && !readCancelled(controller))
            setSubmissionsRefreshing(false);
        }
      })();
      submissionFlight.current = { controller, promise };
      void promise.finally(() => {
        if (submissionFlight.current?.controller === controller)
          submissionFlight.current = null;
      });
      return promise;
    },
    [contestUid, feed],
  );

  useEffect(() => {
    if (sessionReset) return;
    let boundary: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const scheduleBoundary = (data: Contest) => {
      if (stopped) return;
      clearTimeout(boundary);
      const delay = contestStatusRefreshDelay(data, Date.now());
      if (delay !== null) {
        boundary = setTimeout(() => {
          if (document.visibilityState !== "hidden" && !orgSignedOut())
            void loadContest(true);
        }, delay);
      }
    };
    onContestRead.current = scheduleBoundary;
    const stop = startOrgPolling(loadContest, CONTEST_STATUS_POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(boundary);
      stop();
    };
  }, [loadContest, sessionReset]);

  useEffect(() => {
    if (!contest || contest.status === "running" || tab !== "overview") return;
    setTab(defaultTab(contest.status));
  }, [contest, tab, setTab]);

  const pagePending = (submissions ?? []).some(
    (s) => s.status === "queued" || s.status === "running",
  );
  // Independent reads can observe different instants: a healthy zero summary
  // must not slow updates while the visible page still shows queued work.
  // Hidden stale rows must not keep an otherwise idle contest polling quickly.
  const pending =
    summary !== null
      ? summary.pending > 0 ||
        ((tab === "submissions" || Boolean(summaryError)) && pagePending)
      : pagePending;
  const pollMs = !pending
    ? POLL_IDLE_MS
    : (summary?.total ?? 0) > LARGE_CONTEST_SUBMISSIONS
      ? POLL_BUSY_LARGE_MS
      : POLL_BUSY_MS;

  useEffect(() => {
    if (sessionReset) return;
    return startOrgPolling(loadSummary, pollMs, { immediate: false });
  }, [pollMs, loadSummary, sessionReset]);
  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (tab !== "submissions" || sessionReset) return;
    // Drop the rows on the way over: a run list wearing submission rows
    // for even one frame is a staff member reading the wrong thing.
    setSubmissions(null);
    void loadSubmissions(true);
  }, [tab, feed, loadSubmissions, sessionReset]);
  useEffect(() => {
    if (tab !== "submissions" || sessionReset) return;
    return startOrgPolling(loadSubmissions, pollMs, { immediate: false });
  }, [tab, pollMs, loadSubmissions, sessionReset]);

  if (sessionReset)
    return (
      <p role="alert" className="px-6 py-5 text-sm text-slate-600">
        Your session changed.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => window.location.reload()}
        >
          Reload this page
        </button>{" "}
        to continue.
      </p>
    );

  if (error && !contest) {
    return (
      <div className="px-4 py-5 sm:px-6 md:px-8 md:py-6">
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}{" "}
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => void loadContest()}
          >
            Retry status
          </button>
        </p>
      </div>
    );
  }
  // The console's own shape rather than the word "Loading…", in the sizes of a
  // scheduled contest: same wrappers, same line breaks, so the tabs stay where
  // they are when it lands. A long title, a draft's notice or the live strip
  // still move them; nothing says so before the contest is here.
  if (!contest)
    return (
      <div aria-busy="true">
        <span className="sr-only">Loading contest</span>
        <div className="border-b border-slate-200 bg-white px-4 py-5 sm:px-6 md:px-8 md:py-6">
          <div className="mb-3 h-5 w-20 animate-pulse rounded bg-slate-100 [@media(pointer:coarse)]:h-[44px]" />
          {/* As wide as the real parts, so that a row breaks where theirs does.
              The console keeps its text larger than its spacing: hence rem and px. */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="h-8 w-64 max-w-full animate-pulse rounded bg-slate-200" />
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <WindowShape />
                {["w-[calc(2.3rem+64.5px)]", "w-[calc(2.25rem+68px)]", "w-[calc(2.25rem+103px)]"].map((width) => (
                  <div
                    key={width}
                    className={`h-[24px] animate-pulse rounded bg-slate-100 [@media(pointer:coarse)]:h-[44px] ${width}`}
                  />
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {[
                "h-11 w-[calc(4.6rem+56.5px)]",
                "h-[calc(1.83rem+8.7px)] w-[calc(7.1rem+74px)] [@media(pointer:coarse)]:h-[44px]",
                "h-[calc(3.42rem+19.3px)] w-[calc(9.7rem+26px)] [@media(pointer:coarse)]:h-[calc(1.75rem+62px)] [@media(pointer:coarse)]:w-[calc(9.7rem+46px)]",
              ].map((size) => (
                <div
                  key={size}
                  className={`animate-pulse rounded-lg bg-slate-100 ${size}`}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="border-b border-slate-200 bg-white px-4 sm:px-6 md:px-8">
          <div
            data-loading-tabs
            className="flex h-[44px] items-center gap-5 overflow-hidden px-2"
          >
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-4 w-20 shrink-0 animate-pulse rounded bg-slate-100"
              />
            ))}
          </div>
        </div>
        <div className="px-4 pt-5 sm:px-6 md:px-8 md:pt-6">
          <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
        </div>
      </div>
    );

  // Over the whole contest when the API can say, over the loaded page when
  // it cannot. `total` carries which, so the table can be honest about it.
  const counts: Record<string, number> =
    summary !== null && feed === "submissions"
      ? {
          ...summary.verdicts,
          ...(summary.pending > 0 ? { judging: summary.pending } : {}),
        }
      : (submissions ?? []).reduce<Record<string, number>>((acc, s) => {
          const key = s.verdict ?? s.status;
          acc[key] = (acc[key] ?? 0) + 1;
          return acc;
        }, {});
  const total =
    feed === "runs"
      ? (submissions?.length ?? 0)
      : (summary?.total ?? submissions?.length ?? 0);

  return (
    <div
      className={
        notificationsEnabled
          ? "pb-[calc(5rem+env(safe-area-inset-bottom))] has-[[data-notification-preview]]:pb-[calc(12rem+env(safe-area-inset-bottom))]"
          : "pb-6"
      }
    >
      <header className="border-b border-slate-200 bg-white px-4 py-5 sm:px-6 md:px-8 md:py-6">
        <Link
          href="/org/contests"
          className="mb-3 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Contests
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3 md:flex-nowrap">
              <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-950">
                {contest.title}
              </h1>
              <span
                className={`rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${statusClass(contest.status)}`}
              >
                {contest.status}
              </span>
              {/* Whether the contest is *flagged* practice, which decides who
                  may touch it and whether judges warm for it. A title that
                  merely says "(practice)" decides nothing, and the two being
                  indistinguishable here is how an intern ends up locked out
                  of a contest everybody calls the rehearsal. */}
              {contest.is_practice && (
                <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">
                  practice
                </span>
              )}
              {contest.frozen && (
                <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">
                  scoreboard frozen
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span>
                {formatWhen(contest.starts_at)} → {formatWhen(contest.ends_at)}{" "}
                <span className="text-slate-400">
                  ({relativeWhen(contest.starts_at)})
                </span>
              </span>
              <Reschedule
                contest={contest}
                onChanged={refreshContestAfterWrite}
              />
              <FormatSettings
                contest={contest}
                onChanged={refreshContestAfterWrite}
              />
              <FreezeSettings
                contest={contest}
                onChanged={refreshContestAfterWrite}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/org/contests/${contest.uid}/workflow`}
              prefetch={false}
              className="inline-flex min-h-11 items-center rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-violet-600"
            >
              Setup checklist
            </Link>
            {contest.status === "draft" && (
              <PublishButton
                contest={contest}
                onPublished={refreshContestAfterWrite}
              />
            )}
            {/* Only once there is somebody to reach. A draft has no
                candidates, so the control would be an offer the contest
                cannot honour. */}
            {canAnnounce &&
              contest.status !== "draft" &&
              contest.status !== "running" && (
                <button
                  type="button"
                  onClick={() => setAnnouncing(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                >
                  <Megaphone className="h-4 w-4 text-slate-400" aria-hidden />
                  Issue announcement
                </button>
              )}
            {contest.invite_code && <InviteCode code={contest.invite_code} />}
          </div>
        </div>

        {contest.status === "draft" && (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            This contest is a <strong>draft</strong>. Nobody can join with the
            invite code until you publish it
            {contest.problems.length === 0 &&
              " — and it needs at least one problem first"}
            .
          </p>
        )}
      </header>

      {contest.status === "running" && (
        <div className="bg-white px-4 py-2 sm:sticky sm:top-[var(--org-shell-header-height,0px)] sm:z-20 sm:px-6 md:px-8">
          <LiveStatusStrip
            contestUid={contest.uid}
            startsAt={contest.starts_at}
            endsAt={contest.ends_at}
            isPractice={contest.is_practice}
            notificationsEnabled={notificationsEnabled}
            judgingPending={
              canReadContestStats ? (summary?.pending ?? null) : null
            }
            judgingEnabled={canReadContestStats}
            onNavigate={setTab}
            onAnnounce={canAnnounce ? () => setAnnouncing(true) : undefined}
            onRefresh={() => void loadContest()}
          />
        </div>
      )}

      {error && (
        <p
          role="status"
          className="px-4 py-2 text-xs text-amber-800 sm:px-6 md:px-8"
        >
          Could not refresh contest status. Showing the last update.{" "}
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => void loadContest()}
          >
            Retry status
          </button>
        </p>
      )}

      {announcing && (
        <IssueAnnouncementModal
          contestUid={contest.uid}
          contestTitle={contest.title}
          onClose={() => setAnnouncing(false)}
        />
      )}

      <div className="border-b border-slate-200 bg-white px-4 sm:px-6 md:px-8">
        <OrgTabs
          id={tabsId}
          label="Contest sections"
          tabs={visibleTabs}
          active={tab}
          onSelect={setTab}
          onIntent={prepareTab}
          className="gap-5"
          tabClassName="px-2 capitalize"
        >
          {(value) => (
            <>
              {value === "team-round" ? "Team round" : value}
              {value === "invigilation" && (
                <WaitingOnStaffBadge
                  contestUid={contestUid}
                  enabled={notificationsEnabled}
                />
              )}
              {value === "submissions" && total > 0 && (
                <span className="ml-2 rounded-full bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                  {total.toLocaleString()}
                </span>
              )}
            </>
          )}
        </OrgTabs>
      </div>

      {panel(
        "overview",
        <div className="px-4 pt-5 sm:px-6 md:px-8 md:pt-6">
          <ContestOverview
            contestUid={contest.uid}
            pulseEnabled={canReadContestStats}
            timelineEnabled={notificationsEnabled}
            announcementsEnabled={canAnnounce && !announcing}
          />
        </div>,
      )}

      {panel(
        "team-round",
        <TeamRoundPanel
          key={contestUid}
          contestUid={contestUid}
          onChanged={refreshContestAfterWrite}
          contestStartsAt={contest?.starts_at ?? null}
          contestEndsAt={contest?.ends_at ?? null}
          notificationsEnabled={notificationsEnabled}
        />,
      )}

      {summaryError && summary !== null && (
        <p role="status" className="px-6 pt-2 text-xs text-amber-700">
          {summaryError} Showing the last totals.
        </p>
      )}

      {/* Rejudge and the exports belong to submissions, and used to sit pinned
          above every tab — so the Problems tab offered to download a
          submissions CSV, and Rejudge was one stray click away at all times
          from a screen that has nothing to do with it. */}
      {panel(
        "submissions",
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-3 sm:px-6 md:px-8">
            <RejudgeButton
              contestUid={contest.uid}
              onDone={async () => {
                readStore.invalidate("scoreboard");
                readStore.invalidate("analytics");
                await Promise.all([loadSubmissions(true), loadSummary(true)]);
              }}
            />
            <a
              href={`/api/org/contests/${contest.uid}/export?kind=standings`}
              download
              className="inline-flex min-h-[24px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:border-slate-900 [@media(pointer:coarse)]:min-h-[44px]"
            >
              <Download className="h-3.5 w-3.5" />
              Standings CSV
            </a>
            <a
              href={`/api/org/contests/${contest.uid}/export?kind=submissions`}
              download
              className="inline-flex min-h-[24px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:border-slate-900 [@media(pointer:coarse)]:min-h-[44px]"
            >
              <Download className="h-3.5 w-3.5" />
              Submissions CSV
            </a>
          </div>
          {/* A filter over one tab's list, not a second set of page tabs:
              naming these `tab` put two "Submissions" tabs on the page,
              which is ambiguous to a screen reader and to anything else
              that goes looking for the console's own tab by name. */}
          <div
            role="group"
            aria-label="Show submissions or runs"
            className="flex items-center gap-1 border-b border-slate-200 bg-white px-4 sm:px-6 md:px-8"
          >
            {(["submissions", "runs"] as const).map((which) => (
              <button
                key={which}
                type="button"
                aria-pressed={feed === which}
                onClick={() => setFeed(which)}
                className={
                  "min-h-[36px] border-b-2 px-3 py-2 text-sm transition-colors [@media(pointer:coarse)]:min-h-[44px] " +
                  (feed === which
                    ? "border-slate-900 font-medium text-slate-900"
                    : "border-transparent text-slate-500 hover:text-slate-900")
                }
              >
                {which === "runs" ? "Runs" : "Submissions"}
              </button>
            ))}
          </div>
          <div className="px-4 pt-5 sm:px-6 md:px-8 md:pt-6">
            <SubmissionsTab
              submissions={submissions}
              error={submissionError}
              refreshing={submissionsRefreshing}
              onRetry={() => void loadSubmissions()}
              noun={feed === "runs" ? "runs" : "submissions"}
              summaryAvailable={summary !== null && feed === "submissions"}
              counts={counts}
              total={total}
              pending={pending}
              contestUid={contestUid}
              live={notificationsEnabled}
              showScore={contest.scoring_mode === "ioi" && feed !== "runs"}
            />
          </div>
        </>,
      )}
      <div className="px-4 pt-5 sm:px-6 md:px-8 md:pt-6">
        {/* Visited tabs stay mounted but hidden; each one polls only while shown. */}
        {panel(
          "problems",
          <ProblemsTab contest={contest} onChange={refreshContestAfterWrite} />,
          true,
        )}
        {panel(
          "participants",
          <ParticipantsPanel
            contestUid={contest.uid}
            contestTitle={contest.title}
            isPractice={contest.is_practice}
            live={
              tab === "participants" &&
              (contest.status === "running" || contest.status === "scheduled")
            }
            notificationsEnabled={notificationsEnabled}
          />,
          true,
        )}
        {panel(
          "leaderboard",
          <LeaderboardPanel
            contestUid={contest.uid}
            problemLabels={contest.problems.map((p) => p.label)}
            live={tab === "leaderboard" && contest.status === "running"}
            contestTitle={contest.title}
            submissionTotal={summary?.total ?? null}
          />,
          true,
        )}
        {panel("analytics", <AnalyticsPanel contestUid={contest.uid} />, true)}
        {panel(
          "invigilation",
          <InvigilationPanel
            contestUid={contest.uid}
            startsAt={contest.is_practice ? undefined : contest.starts_at}
            endsAt={contest.is_practice ? undefined : contest.ends_at}
            notificationsEnabled={notificationsEnabled}
            active={tab === "invigilation"}
          />,
          true,
        )}
        {/* Not kept alive: the fleet panel polls on its own timer. */}
        {panel(
          "judging",
          <ContestJudging
            contestUid={contest.uid}
            isPractice={contest.is_practice}
            isDraft={contest.status === "draft"}
          />,
        )}
      </div>
      <ContestNotifications
        contestUid={contestUid}
        enabled={notificationsEnabled}
        onNavigate={setTab}
      />
    </div>
  );
}

/** Move the contest window.
 *
 * Reached for constantly while testing: a contest created with tomorrow's
 * default start cannot be exercised today, and without this the only remedy
 * is creating another one — orphaning the invite code, the roster, and any
 * problems already attached.
 */
/** Format, penalty and languages after creation.
 *
 * Changing the format of a running contest re-ranks everyone at once, so it
 * is allowed (fixing a mistake is exactly when it is needed) but confirmed.
 */
function FormatSettings({ contest, onChanged }: { contest: Contest; onChanged: () => void }) {
  const initial: ContestFormat = {
    scoring_mode: ((contest.scoring_mode as ScoringMode) || "ams") as ScoringMode,
    penalty_minutes: contest.penalty_minutes ?? 20,
    languages: contest.languages ?? [],
  };
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<ContestFormat>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, confirm] = useConfirm();
  const label = SCORING_MODES.find((m) => m.id === initial.scoring_mode)?.name ?? "AMS classic";

  async function save() {
    if (
      contest.status === "running" &&
      format.scoring_mode !== initial.scoring_mode &&
      !(await confirm({
        title: "Change the format of a running contest?",
        body: "Every row on the leaderboard is recomputed under the new rules at once.",
        confirmLabel: "Change format",
      }))
    ) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      await json(
        await fetch(`/api/org/contests/${contest.uid}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scoring_mode: format.scoring_mode,
            // Only ICPC shows the field, so only ICPC may change it.
            penalty_minutes:
              format.scoring_mode === "icpc"
                ? format.penalty_minutes
                : initial.penalty_minutes,
            languages: format.languages,
          }),
        }),
      );
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the format.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setFormat(initial);
          setOpen(true);
        }}
        className="inline-flex min-h-[24px] items-center gap-1.5 rounded px-2 py-0.5 text-xs text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 [@media(pointer:coarse)]:min-h-[44px]"
        title="Scoring format and languages"
      >
        <Trophy className="h-3.5 w-3.5" />
        {label}
        {initial.scoring_mode === "icpc" ? ` · ${initial.penalty_minutes} min penalty` : ""}
      </button>
    );
  }

  return (
    <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-slate-50 p-3">
      <ContestFormatFields value={format} onChange={setFormat} idPrefix={`fmt-${contest.uid}`} />
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      <div className="mt-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={save}
          disabled={
            busy ||
            (format.scoring_mode === "icpc" &&
              Boolean(penaltyProblem(format.penalty_minutes)))
          }
          className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-40"
        >
          {busy ? "Saving…" : "Save format"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded px-2.5 py-1 text-xs text-slate-500 hover:text-slate-900"
        >
          Cancel
        </button>
      </div>
      {dialog}
    </div>
  );
}

function Reschedule({
  contest,
  onChanged,
}: {
  contest: Contest;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Only what somebody typed. Everything else is read from the contest as it
  // is now, which "Start now", End or a colleague may have changed.
  const [times, setTimes] = useState<WindowEdits>(NO_EDITS);
  const [judgesTyped, setJudges] = useState<string | null>(null);
  const [expectedTyped, setExpected] = useState<string | null>(null);
  const starts = times.starts ?? toLocalInput(contest.starts_at);
  const ends = times.ends ?? toLocalInput(contest.ends_at);
  const judges = judgesTyped ?? (contest.judge_instances ? String(contest.judge_instances) : "");
  const expected =
    expectedTyped ?? (contest.expected_candidates ? String(contest.expected_candidates) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, confirm] = useConfirm();

  const planned = plannedWindow(contest, times);
  const invalid = planned === null;

  function start() {
    setTimes(NO_EDITS);
    setJudges(null);
    setExpected(null);
    setError("");
    setOpen(true);
  }

  /** Times that candidates already see are not moved without a question. */
  async function saveForm() {
    if (!planned) return;
    const moved = planned.startsMoved || planned.endsMoved;
    // A draft is seen by nobody, and a practice contest has no window.
    if (moved && contest.status !== "draft" && !contest.is_practice) {
      const live = contest.status === "running";
      const effect = windowEffect(live, planned, Date.now());
      const ok = await confirm({
        title: live ? "Change the times of a live contest?" : "Change the contest times?",
        body: (
          <>
            {planned.startsMoved && (
              <p>
                Start: {formatWhen(contest.starts_at)} becomes{" "}
                <strong>{formatWhen(planned.starts_at)}</strong>
              </p>
            )}
            {planned.endsMoved && (
              <p>
                End: {formatWhen(contest.ends_at)} becomes{" "}
                <strong>{formatWhen(planned.ends_at)}</strong>
              </p>
            )}
            {live && <p>This applies to people already sitting.</p>}
            {effect && <p className="font-medium text-red-700">{effect}</p>}
          </>
        ),
        confirmLabel: "Change the times",
        danger: live || effect !== "",
      });
      if (!ok) return;
    }
    await save(planned.starts_at, planned.ends_at);
  }

  async function save(startISO: string, endISO: string) {
    setBusy(true);
    setError("");
    try {
      await json(
        await fetch(`/api/org/contests/${contest.uid}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            starts_at: startISO,
            ends_at: endISO,
            // 0 is how "blank" travels: it means hand sizing back to the
            // roster, which is a different instruction from "leave it
            // alone" and needs a value of its own to say so.
            judge_instances: judges.trim() === "" ? 0 : Number(judges),
            expected_candidates: expected.trim() === "" ? 0 : Number(expected),
          }),
        }),
      );
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reschedule.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={start}
        className="inline-flex min-h-[24px] items-center gap-1.5 rounded px-2 py-0.5 text-xs text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 [@media(pointer:coarse)]:min-h-[44px]"
      >
        <CalendarClock className="h-3.5 w-3.5" />
        Reschedule
      </button>
    );
  }

  return (
    <div className="w-full max-w-md rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-slate-600">
          Starts
          <input
            type="datetime-local"
            value={starts}
            onChange={(e) => setTimes({ ...times, starts: e.target.value })}
            className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
          />
        </label>
        <label className="text-xs text-slate-600">
          Ends
          <input
            type="datetime-local"
            value={ends}
            onChange={(e) => setTimes({ ...times, ends: e.target.value })}
            className={`mt-0.5 w-full rounded border px-2 py-1 text-xs ${
              invalid ? "border-red-400" : "border-slate-300"
            }`}
          />
        </label>
        <label className="text-xs text-slate-600">
          Judges
          <input
            type="number"
            min={1}
            value={judges}
            onChange={(e) => setJudges(e.target.value)}
            placeholder="From the roster"
            className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
          />
        </label>
        <label className="text-xs text-slate-600">
          Expected candidates
          <input
            type="number"
            min={1}
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
            placeholder="From the roster"
            className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-xs"
          />
        </label>
        <p className="self-end text-xs text-slate-400">
          Blank lets the roster decide. An empty roster with no expected count
          warms one judge. They start an hour before the contest.
        </p>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => void saveForm()}
          disabled={busy || invalid}
          className="min-h-[24px] rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]"
        >
          {busy ? "Saving…" : "Save"}
        </button>
        {/* The reason this control exists: making a contest testable now. */}
        <button
          type="button"
          onClick={async () => {
            const ok = await confirm({
              title: "Start this contest now for 3 hours?",
              body: (
                <p>
                  The start moves to one minute ago and the end to 3 hours from
                  now, replacing the current schedule
                  {contest.status === "running"
                    ? ", including for people already sitting"
                    : ""}
                  .
                </p>
              ),
              confirmLabel: "Start now for 3 hours",
              danger: contest.status === "running",
            });
            if (!ok) return;
            const now = new Date();
            save(
              new Date(now.getTime() - 60_000).toISOString(),
              new Date(now.getTime() + 3 * 60 * 60_000).toISOString(),
            );
          }}
          disabled={busy}
          className="min-h-[24px] rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700 disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]"
        >
          Start now (3h)
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-[24px] rounded px-2 py-1 text-xs text-slate-600 [@media(pointer:coarse)]:min-h-[44px]"
        >
          Cancel
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {dialog}
    </div>
  );
}

/** As wide as the start and end of a contest, which depends on how this browser
 * writes dates. The server cannot know that, so it sends the longer, usual
 * one and the browser puts its own in; the sample itself is never shown. */
function WindowShape() {
  const [sample, setSample] = useState(
    "Nov 20, 2026, 10:00 AM → Nov 20, 2026, 1:00 PM (in 6 days)",
  );
  useLayoutEffect(() => {
    const at = (hour: number) =>
      formatWhen(new Date(2026, 10, 20, hour).toISOString());
    setSample(`${at(10)} → ${at(13)} (in 6 days)`);
  }, []);
  return (
    <div className="min-h-5 animate-pulse rounded bg-slate-100 text-sm">
      <span className="invisible">{sample}</span>
    </div>
  );
}

/** Draft → live.
 *
 * A contest is created as a draft on purpose: problems are added before
 * anyone can get in. But that only works if there is a way out of draft, and
 * without this the invite code silently refused everyone with "contest has
 * not been published yet".
 */
function PublishButton({
  contest,
  onPublished,
}: {
  contest: Contest;
  onPublished: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialog, confirm] = useConfirm();

  async function publish() {
    const waiting = notReady(contest.problems);
    const ok = await confirm({
      title: waiting.length
        ? "This contest cannot be published yet"
        : "Publish this contest?",
      blocked: waiting.length > 0,
      body: waiting.length ? (
        <>
          <p>
            Every Polygon problem must pass verification first. Until then
            candidates could open it but not submit.
          </p>
          <ProblemReadinessList problems={waiting} />
          <p>
            This page checks again every 30 seconds. If a problem failed, open
            Problems, read its verification report, then remove it here and add
            the corrected version.
          </p>
        </>
      ) : (
        <>
          <p>
            The invite code starts working and the contest appears in
            candidates’ apps.
          </p>
          {contest.is_practice ? (
            <p>
              A practice contest is untimed: it opens as soon as you publish it,
              whatever start time is set.
            </p>
          ) : (
            <p>It does not start the contest; it opens at its scheduled start.</p>
          )}
          <ProblemReadinessList problems={contest.problems} />
        </>
      ),
      confirmLabel: "Publish contest",
      cancelLabel: "Not yet",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await json(
        await fetch(`/api/org/contests/${contest.uid}/schedule`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      );
      onPublished();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="text-right">
      <MainButton
        type="button"
        onClick={publish}
        disabled={busy}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Send className="h-4 w-4" />
        )}
        {busy ? "Publishing…" : "Publish"}
      </MainButton>
      {error && (
        <p role="alert" className="mt-1 max-w-xs text-xs text-red-600">
          {error}
        </p>
      )}
      {dialog}
    </div>
  );
}

/** What the judge says about each verified problem. Nothing for .cxxpkg ones. */
function ProblemReadinessList({ problems }: { problems: ContestProblem[] }) {
  const checked = problems.filter((p) => readinessOf(p) !== null);
  if (!checked.length) return null;
  return (
    <ul
      aria-label="Problem verification"
      className="max-h-48 space-y-1.5 overflow-y-auto rounded-md border border-slate-200 p-2.5"
    >
      {checked.map((p) => (
        <li key={p.uid} className="flex items-center justify-between gap-3">
          <span className="min-w-0 break-words">
            {p.label}. {p.title}
          </span>
          <span className="shrink-0">
            <StatusChip status={readinessOf(p)!} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function InviteCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard is blocked in some contexts; the code is on screen anyway.
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
        Invite code
      </p>
      <div className="mt-1 flex items-center gap-2">
        <code className="font-mono text-lg font-semibold tracking-[0.2em] text-slate-900">
          {code}
        </code>
        <button
          type="button"
          onClick={copy}
          aria-label="Copy invite code"
          className="grid min-h-[24px] min-w-[24px] place-items-center rounded text-slate-500 transition hover:bg-white hover:text-slate-900 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
        >
          {copied ? (
            <Check className="h-4 w-4 text-emerald-600" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
}

function ProblemsTab({
  contest,
  onChange,
}: {
  contest: Contest;
  onChange: () => Promise<unknown>;
}) {
  const count = useRef<HTMLParagraphElement>(null);
  const [adding, setAdding] = useState(false);
  // Staff read the statement far more often than they edit the row, so the
  // title opens what the room was served.
  const [preview, setPreview] = useState<ContestProblem | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p ref={count} tabIndex={-1} className="text-sm text-slate-500">
          {contest.problems.length} problem
          {contest.problems.length === 1 ? "" : "s"}
        </p>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 transition hover:border-slate-900"
        >
          <Plus className="h-4 w-4" />
          Add problem
        </button>
      </div>

      {adding && (
        <AddProblemForm
          contestUid={contest.uid}
          usedLabels={contest.problems.map((p) => p.label)}
          published={contest.status !== "draft"}
          onDone={() => {
            setAdding(false);
            onChange();
          }}
        />
      )}

      {contest.problems.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
          No problems yet. A contest with no problems cannot be taken.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Label</th>
                <th className="px-4 py-2.5">Title</th>
                <th className="px-4 py-2.5">Verification</th>
                <th className="px-4 py-2.5">Limits</th>
                <th className="px-4 py-2.5 text-right">Score</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {contest.problems.map((p) => (
                <Fragment key={p.uid}>
                <tr>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {p.label}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setPreview(p)}
                      className="text-left text-slate-700 underline decoration-slate-300 underline-offset-2 hover:text-slate-900 hover:decoration-slate-900"
                    >
                      {p.title}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    {readinessOf(p) ? (
                      <StatusChip status={readinessOf(p)!} />
                    ) : (
                      <span className="text-xs text-slate-500">
                        {p.judge_kind && p.judge_kind !== "cp"
                          ? "Not needed"
                          : "Not reported"}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {p.time_limit_ms ? `${p.time_limit_ms} ms` : "default"} ·{" "}
                    {p.memory_limit_mb ? `${p.memory_limit_mb} MB` : "default"}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700">
                    {p.score}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {/* Wide enough for both buttons: only a reason wraps. */}
                    <span className="inline-flex min-w-[calc(48px+0.25rem)] flex-wrap items-center justify-end gap-1 [@media(pointer:coarse)]:min-w-[calc(88px+0.25rem)]">
                      <button
                        type="button"
                        onClick={() =>
                          setEditing((uid) => (uid === p.uid ? null : p.uid))
                        }
                        aria-expanded={editing === p.uid}
                        aria-label={`Edit problem ${p.label}`}
                        title="Edit label, score, order and limits"
                        className="grid min-h-[24px] min-w-[24px] place-items-center rounded text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <RemoveButton
                        label={`Remove problem ${p.label}`}
                        hint="Remove from this contest"
                        question={{
                          title: `Remove problem ${p.label}, ${p.title}?`,
                          body: (
                            <>
                              <p>
                                It is taken out of {contest.title}, with its
                                label, score and limits. The problem itself
                                stays under Problems, and you can add it again.
                              </p>
                              <p>
                                If anyone has run or submitted code for it
                                here, the server refuses and nothing changes.
                              </p>
                            </>
                          ),
                          confirmLabel: "Remove problem",
                        }}
                        url={`/api/org/contests/${contest.uid}/problems/${p.uid}`}
                        onDone={onChange}
                        list={count}
                      />
                    </span>
                  </td>
                </tr>
                {editing === p.uid && (
                  <tr>
                    <td colSpan={6} className="p-0">
                      <ContestProblemEditor
                        contest={contest}
                        problem={p}
                        onSaved={onChange}
                        onClose={() => setEditing(null)}
                      />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {preview && (
        <ContestProblemModal
          problem={preview}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}

function AddProblemForm({
  contestUid,
  usedLabels,
  published,
  onDone,
}: {
  contestUid: string;
  usedLabels: string[];
  /** Past the publish check, so an unverified version has nothing to stop it. */
  published: boolean;
  onDone: () => void;
}) {
  const [problems, setProblems] = useState<Problem[]>([]);
  const [versionUid, setVersionUid] = useState("");
  // Suggest the next free letter rather than making the setter work it out.
  const nextLabel =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
      .split("")
      .find((l) => !usedLabels.includes(l)) ?? "";
  const [label, setLabel] = useState(nextLabel);
  const [score, setScore] = useState(100);
  const [timeLimit, setTimeLimit] = useState("");
  const [memoryLimit, setMemoryLimit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        setProblems(
          await json<Problem[]>(
            await fetch("/api/org/problems", { cache: "no-store" }),
          ),
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load problems.",
        );
      }
    })();
  }, []);

  // Only versions with a package can actually judge anything.
  const options = problems.flatMap((p) =>
    p.versions
      .filter((v) => v.has_package)
      .map((v) => ({ problem: p, version: v })),
  );
  const chosen = options.find(({ version }) => version.uid === versionUid);
  const chosenState = chosen ? readinessOf(chosen.version) : null;
  const usable = (state: ReturnType<typeof readinessOf>) =>
    state === null || state === "ready" || (state !== "failed" && !published);
  const badLimit = [timeLimit, memoryLimit].some(
    (text) => text.trim() !== "" && !/^[1-9]\d*$/.test(text.trim()),
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await json(
        await fetch(`/api/org/contests/${contestUid}/problems`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            problem_version_uid: versionUid,
            label,
            score,
            custom_time_limit_ms: limitValue(timeLimit),
            custom_memory_limit_mb: limitValue(memoryLimit),
          }),
        }),
      );
      onDone();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not add the problem.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mb-4 space-y-4 rounded-xl border border-slate-200 bg-white p-5"
    >
      <div>
        <label className="block text-sm font-medium text-slate-700">
          Problem version
        </label>
        <select
          aria-label="Problem version"
          value={versionUid}
          onChange={(e) => setVersionUid(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
        >
          <option value="">Choose…</option>
          {options.map(({ problem, version }) => {
            const state = readinessOf(version);
            return (
              <option
                key={version.uid}
                value={version.uid}
                disabled={!usable(state)}
              >
                {problem.title} · v{version.version}
                {state && ` · ${READINESS_TEXT[state]}`}
              </option>
            );
          })}
        </select>
        {chosenState && (
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <StatusChip status={chosenState} />
            {chosenState !== "ready" &&
              "You can add it now. The contest cannot be published until it is verified."}
          </p>
        )}
        {published && (
          <p className="mt-1 text-xs text-slate-500">
            This contest is published, so only verified versions can be added.
          </p>
        )}
        {options.length === 0 && (
          <p className="mt-1 text-xs text-amber-700">
            No problem has an uploaded package yet. Upload one under Problems
            first.
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium text-slate-700">
            Label
          </label>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value.toUpperCase().slice(0, 8))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          />
          {usedLabels.includes(label) && (
            <p className="mt-1 text-xs text-red-600">
              That label is already used.
            </p>
          )}
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700">
            Score
          </label>
          <input
            type="number"
            min={0}
            value={score}
            onChange={(e) => setScore(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
          />
        </div>
        <label className="block text-sm font-medium text-slate-700">
          Time limit (ms)
          <input
            type="number"
            min={1}
            step={1}
            value={timeLimit}
            onChange={(e) => setTimeLimit(e.target.value)}
            placeholder={
              chosen?.version.time_limit_ms
                ? `Package limit: ${chosen.version.time_limit_ms}`
                : "Package limit"
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-slate-900"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Memory limit (MB)
          <input
            type="number"
            min={1}
            step={1}
            value={memoryLimit}
            onChange={(e) => setMemoryLimit(e.target.value)}
            placeholder={
              chosen?.version.memory_limit_mb
                ? `Package limit: ${chosen.version.memory_limit_mb}`
                : "Package limit"
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-slate-900"
          />
        </label>
      </div>
      <p className="text-xs text-slate-500">
        Leave the limits blank to use the package&apos;s own. Limits are whole
        numbers.
      </p>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <MainButton
          type="submit"
          disabled={
            busy ||
            !versionUid ||
            !label ||
            usedLabels.includes(label) ||
            badLimit ||
            !usable(chosenState)
          }
        >
          {busy ? "Adding…" : "Add"}
        </MainButton>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg px-4 py-2 text-sm text-slate-500 hover:text-slate-900"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function SubmissionsTab({
  submissions,
  error,
  refreshing,
  onRetry,
  summaryAvailable,
  counts,
  total,
  pending,
  contestUid,
  live,
  showScore = false,
  noun = "submissions",
}: {
  contestUid: string;
  live: boolean;
  /** IOI only: elsewhere a submission's points do not add to the standings. */
  showScore?: boolean;
  /** What this list holds, so the empty and partial copy can say it. */
  noun?: string;
  submissions: ContestSubmission[] | null;
  error: string;
  refreshing: boolean;
  onRetry: () => void;
  summaryAvailable: boolean;
  counts: Record<string, number>;
  /** Every submission in the contest, which is usually more than are listed. */
  total: number;
  pending: boolean;
}) {
  const [openParticipant, setOpenParticipant] = useState<string | null>(null);
  if (submissions === null) {
    return error ? (
      <p role="alert" className="text-sm text-red-700">
        {error}{" "}
        <button type="button" className="underline" onClick={onRetry}>
          Retry
        </button>
      </p>
    ) : (
      <LoadingPanel />
    );
  }
  if (submissions.length === 0) {
    return (
      <div>
        {refreshing && (
          <p role="status" className="mb-2 text-xs text-slate-500">
            Refreshing {noun}…
          </p>
        )}
        {error && (
          <p role="alert" className="mb-2 text-xs text-amber-700">
            {error} Showing the last read.{" "}
            <button type="button" className="underline" onClick={onRetry}>
              Retry
            </button>
          </p>
        )}
        <p className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
          No {noun} yet.
        </p>
      </div>
    );
  }

  return (
    <div>
      {refreshing && (
        <p role="status" className="mb-2 text-xs text-slate-500">
          Refreshing {noun}…
        </p>
      )}
      {error && (
        <p role="alert" className="mb-2 text-xs text-amber-700">
          {error} Showing the last read.
        </p>
      )}
      {!summaryAvailable && (
        <p className="mb-2 text-xs text-slate-500">
          Counts are for the loaded page; contest totals are unavailable.
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {pending && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
            <Activity className="h-3.5 w-3.5 animate-pulse" />
            judging
          </span>
        )}
        {Object.entries(counts)
          .sort((a, b) => b[1] - a[1])
          .map(([key, n]) => (
            <span
              key={key}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium ${verdictClassLight(key)}`}
            >
              {key} · {n}
            </span>
          ))}
      </div>

      {total > submissions.length && (
        <p className="mb-2 text-xs text-slate-500">
          Showing the {submissions.length.toLocaleString()} most recent of{" "}
          {total.toLocaleString()}. The counts above are for the whole contest;
          export the CSV for every row.
        </p>
      )}

      <ParticipantModal
        handle={openParticipant}
        onClose={() => setOpenParticipant(null)}
        contest={{ uid: contestUid, live }}
      />
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2.5">When</th>
              <th className="px-4 py-2.5">Who</th>
              <th className="px-4 py-2.5">Problem</th>
              <th className="px-4 py-2.5">Verdict</th>
              {showScore && (
                <th className="px-4 py-2.5 text-right">Points</th>
              )}
              <th className="px-4 py-2.5 text-right">Tests</th>
              <th className="px-4 py-2.5 text-right">Time</th>
              <th className="px-4 py-2.5 text-right">Memory</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {submissions.map((s) => (
              <tr key={s.uid} className="hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">
                  {new Date(s.created_at).toLocaleTimeString()}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenParticipant(
                        personUserUid(s.user_uid, null, null) ?? s.username,
                      )
                    }
                    onPointerEnter={preloadParticipantProfile}
                    onFocus={preloadParticipantProfile}
                    className="min-h-11 text-left font-medium text-slate-900 hover:underline md:min-h-8"
                  >
                    {s.display_name || s.username}
                  </button>
                </td>
                <td className="px-4 py-2.5 font-medium text-slate-900">
                  {s.problem_label}
                </td>
                <td className="px-4 py-2.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-medium ${verdictClassLight(s.verdict ?? s.status)}`}
                  >
                    {s.verdict ?? s.status}
                  </span>
                </td>
                {showScore && (
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums text-slate-900">
                    {s.verdict ? s.score : ""}
                  </td>
                )}
                <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">
                  {s.total_count ? `${s.passed_count}/${s.total_count}` : "—"}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">
                  {s.max_runtime_ms ? `${s.max_runtime_ms} ms` : "—"}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">
                  {s.max_memory_kb
                    ? `${Math.round(s.max_memory_kb / 1024)} MB`
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Re-run judging.
 *
 * Defaults to `SE` only, because that is the case worth repairing: a
 * System Error is the judge having failed, not the contestant. Re-running
 * an entire contest disturbs results that were already correct, so the
 * broader option is deliberately one click further away.
 */
function RejudgeButton({
  contestUid,
  onDone,
}: {
  contestUid: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [warning, setWarning] = useState("");
  const [started, setStarted] = useState<string>();
  const [progress, setProgress] = useState<RejudgeProgress[]>([]);
  const [dialog, confirm] = useConfirm();
  const refresh = useRef(onDone);
  useEffect(() => {
    refresh.current = onDone;
  }, [onDone]);
  // Also on opening the tab: a large rejudge outlives the page that started it.
  useEffect(
    () =>
      followRejudges(
        contestUid,
        setProgress,
        () => {
          setWarning("");
          refresh.current();
        },
        started,
      ),
    [contestUid, started],
  );

  async function run(verdict: string) {
    const ok = await confirm(
      verdict
        ? {
            title: "Re-run every System Error submission?",
            body: (
              <p>
                Only submissions where the judge itself failed (SE) are re-run.
                Other verdicts stay as they are.
              </p>
            ),
            confirmLabel: "Rejudge system errors",
          }
        : {
            title: "Re-run every submission in this contest?",
            body: (
              <>
                <p>
                  All verdicts are recalculated, including ones that were
                  already correct. Scores and the leaderboard can change while
                  the queue runs.
                </p>
                <p>
                  During a live contest this also slows judging for new
                  submissions.
                </p>
              </>
            ),
            confirmLabel: "Rejudge everything",
            danger: true,
            typeToConfirm: "REJUDGE",
          },
    );
    if (!ok) return;
    setBusy(true);
    setResult("");
    setWarning("");
    setStarted(undefined);
    try {
      const query = verdict ? `?verdict=${verdict}` : "";
      const res = await fetch(
        `/api/org/contests/${contestUid}/rejudge${query}`,
        {
          method: "POST",
        },
      );
      const data = (await res.json().catch(() => ({}))) as RejudgeStarted & {
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Could not rejudge.");
      setResult(startedText(data));
      setWarning(data.warning ?? "");
      setStarted(data.rejudge_uid);
      setOpen(false);
      onDone();
    } catch (err) {
      setResult(err instanceof Error ? err.message : "Could not rejudge.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-[24px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:border-slate-900 [@media(pointer:coarse)]:min-h-[44px]"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
        Rejudge
      </button>

      {open && (
        <span className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => run("SE")}
            disabled={busy}
            className="min-h-[24px] rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]"
          >
            System errors only (SE)
          </button>
          <button
            type="button"
            onClick={() => run("")}
            disabled={busy}
            className="min-h-[24px] rounded border border-amber-400 px-2.5 py-1 text-xs text-amber-800 disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]"
          >
            Everything
          </button>
        </span>
      )}

      {/* Progress says all the first answer did, and stays current. */}
      {result && !progress.some((row) => row.uid === started) && (
        <span className="text-xs text-slate-500">{result}</span>
      )}
      {progress.map((row) => (
        <span key={row.uid} role="status" className="text-xs text-slate-500">
          {progressText(row)}
        </span>
      ))}
      {warning && <span className="text-xs text-amber-700">{warning}</span>}
      {dialog}
    </span>
  );
}
