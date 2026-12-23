"use client";

import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Bell, Check, ChevronDown, ExternalLink, Loader2, RefreshCw, X } from "lucide-react";
import type { OrgNotification } from "@/lib/client/orgNotifications";
import { OrgTabPanel, OrgTabs } from "./OrgTabs";

type Action = "approve-resume" | "reject-resume" | "resolve-incident";
type Props = {
  items: OrgNotification[];
  /** Items about a program that is still open, each with a key per program and person. */
  programs: ReadonlyMap<string, readonly string[]>;
  loading: boolean;
  updatedAt?: number | null;
  errors: string[];
  busyIds: ReadonlySet<string>;
  actionErrors: Record<string, string>;
  onAction: (id: string, action: Action) => Promise<void>;
  onRefresh: () => Promise<void>;
  onReview?: (item: OrgNotification) => void;
  onReviewIntent?: () => void;
};
type Group = "entries" | "help" | "history" | "records";
const GROUPS = ["entries", "help", "history", "records"] as const;
const LABELS = { entries: "Entries", help: "Help", history: "History", records: "Records" };
/** Written by the exam app. It calls nobody, except about a program that is still open. */
const isRecord = (item: OrgNotification) => item.kind === "flag" || item.fromApp === true;
const PAGE_SIZE = 50;
const timeFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const buttonClass = "rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";
function timestamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : timeFormat.format(date);
}

const NotificationCard = memo(function NotificationCard({ item, programOpen, busy, error, confirmation, onCancel, onConfirm, onAction, onReview, onReviewIntent }: {
  item: OrgNotification; programOpen: boolean; busy: boolean; error?: string;
  confirmation?: Action;
  onCancel: () => void;
  onConfirm: (id: string, action: Action) => void;
  onAction: (id: string, action: Action) => void;
  onReview?: (item: OrgNotification) => void;
  onReviewIntent?: () => void;
}) {
  const cancelButton = useRef<HTMLButtonElement>(null);
  const actionButton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (confirmation) cancelButton.current?.focus();
  }, [confirmation]);
  const cancel = () => { onCancel(); actionButton.current?.focus(); };
  const request = (event: React.MouseEvent<HTMLButtonElement>, action: Action) => {
    actionButton.current = event.currentTarget;
    onAction(item.id, action);
  };
  return <li className="rounded-xl border border-slate-200 bg-white p-3 [overflow-wrap:anywhere]" onKeyDown={event => {
    if (confirmation && event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancel(); }
  }}>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="break-words text-sm font-semibold text-slate-900">{item.person || item.loginId || "Participant"}</p>
        {item.loginId && item.loginId !== item.person && <p className="break-all text-xs text-slate-500">{item.loginId}</p>}
      </div>
      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${item.pending && (!item.fromApp || programOpen) ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
        {item.kind === "flag" ? `${(item.count ?? 1).toLocaleString("en")} ${item.count === 1 ? "entry" : "entries"}` : item.status === "unconfirmed" ? "Status unconfirmed" : item.status.replaceAll("_", " ")}
      </span>
    </div>
    <p className="mt-2 text-xs font-medium text-slate-600">{item.kind === "resume" ? "Re-entry request" : programOpen ? "Program still open" : isRecord(item) ? "Recorded by the app" : "Help request"}</p>
    {item.message && item.kind !== "flag" && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{item.message}</p>}
    {item.status === "unconfirmed" && <p className="mt-2 text-xs text-slate-500">No longer in the latest response; it may have been handled elsewhere or omitted by the listing limit.</p>}
    <time dateTime={item.createdAt} className="mt-2 block text-[11px] text-slate-500">{timestamp(item.createdAt)}</time>
    {item.pending && item.kind === "resume" && <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" disabled={busy} onClick={event => request(event, "approve-resume")} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Check className="h-3.5 w-3.5" aria-hidden="true" />} Allow re-entry
      </button>
      <button type="button" disabled={busy} onClick={event => request(event, "reject-resume")} title="Decline this re-entry request; this does not permanently ban the participant" className={buttonClass}>Block request</button>
    </div>}
    {item.pending && item.kind === "incident" && <button type="button" disabled={busy} onClick={event => request(event, "resolve-incident")} className={`mt-3 inline-flex items-center gap-1.5 ${buttonClass}`}>
      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />} Mark resolved
    </button>}
    {confirmation && item.pending && !busy && <div role="group" aria-label="Confirm decision" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <p className="text-sm font-medium text-slate-900">{confirmation === "approve-resume" ? "Allow re-entry" : confirmation === "reject-resume" ? "Block this request" : item.fromApp ? "Mark this report resolved" : "Mark this help request resolved"} for {item.person || item.loginId || "this participant"}?</p>
      <p className="mt-1 text-xs text-slate-600">{confirmation === "approve-resume" ? "This grants permission to resume under the contest’s existing rules." : confirmation === "reject-resume" ? "This declines only this re-entry request." : item.fromApp ? "It stays on the person’s profile." : "This moves the request to History."}</p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => onConfirm(item.id, confirmation)} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800">Yes, {confirmation === "approve-resume" ? "allow" : confirmation === "reject-resume" ? "block" : "resolve"}</button>
        <button ref={cancelButton} type="button" onClick={cancel} className={buttonClass}>No, cancel</button>
      </div>
    </div>}
    {item.kind === "flag" && onReview && <button type="button" onPointerEnter={onReviewIntent} onFocus={onReviewIntent} onClick={() => onReview(item)} className={`mt-3 inline-flex items-center gap-1.5 ${buttonClass}`}><ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Review participant</button>}
    {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
  </li>;
});

/** Presentation only: the parent owns polling, authorization and retained records. */
export function OrgNotificationDrawer({ items, programs, loading, updatedAt, errors, busyIds, actionErrors, onAction, onRefresh, onReview, onReviewIntent }: Props) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [group, setGroup] = useState<Group>("entries");
  const [confirmation, setConfirmation] = useState<{id: string; action: Action} | null>(null);
  const confirmationRef = useRef<{id: string; action: Action} | null>(null);
  const confirmationTrigger = useRef<HTMLElement | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [toast, setToast] = useState<OrgNotification | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);
  const seenIds = useRef<Set<string> | null>(null);
  const seenPrograms = useRef(new Set<string>());
  const inFlight = useRef(new Set<string>());
  const refreshInFlight = useRef(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();
  const grouped = useMemo(() => {
    const result: Record<Group, OrgNotification[]> = { entries: [], help: [], history: [], records: [] };
    const open: OrgNotification[] = [];
    for (const item of items) {
      if (programs.has(item.id) && item.pending) open.push(item);
      else result[isRecord(item) ? "records" : !item.pending ? "history" : item.kind === "resume" ? "entries" : "help"].push(item);
    }
    // People who wait for an answer always come first.
    result.help.push(...open);
    return result;
  }, [items, programs]);
  // People who wait for an answer, and programs that are still open.
  const attentionCount = grouped.entries.length + grouped.help.length;
  const checkedTime = useMemo(() => updatedAt ? timestamp(new Date(updatedAt).toISOString()) : "", [updatedAt]);

  useEffect(() => {
    const reset = () => {
      setToast(null);
      confirmationRef.current = null;
      setConfirmation(null);
      setAnnouncement("");
      setLocalErrors({});
      seenIds.current = null;
      seenPrograms.current.clear();
    };
    window.addEventListener("ams:org-session-reset", reset);
    return () => window.removeEventListener("ams:org-session-reset", reset);
  }, []);
  useEffect(() => {
    if (!seenIds.current) {
      // All initial streams form the baseline; a slower initial response is not a new arrival.
      if (!loading) {
        seenIds.current = new Set(items.map(item => item.id));
        for (const keys of programs.values()) for (const key of keys) seenPrograms.current.add(key);
      }
      return;
    }
    const fresh = items.filter(item => item.pending && !isRecord(item) && !seenIds.current!.has(item.id));
    // The app files its list again after every change: only a program not seen before calls.
    for (const item of items) if (item.pending && programs.get(item.id)?.some(key => !seenPrograms.current.has(key))) fresh.push(item);
    for (const item of items) seenIds.current.add(item.id);
    for (const keys of programs.values()) for (const key of keys) seenPrograms.current.add(key);
    if (fresh.length) {
      setAnnouncement(`${fresh.length} new admin notification${fresh.length === 1 ? "" : "s"}. Latest: ${fresh[0].person || fresh[0].loginId || "Participant"}.`);
      if (!open) setToast(fresh[0]);
    }
  }, [items, programs, loading, open]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 8000);
    return () => window.clearTimeout(timeout);
  }, [toast]);
  const cancelAction = useCallback(() => {
    confirmationRef.current = null;
    setConfirmation(null);
    confirmationTrigger.current?.focus();
  }, []);
  const close = useCallback(() => { confirmationRef.current = null; setConfirmation(null); setOpen(false); launcher.current?.focus(); }, []);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); if (confirmationRef.current) cancelAction(); else close(); }
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [open, close, cancelAction]);
  const act = useCallback(async (id: string, action: Action) => {
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setLocalErrors(previous => ({ ...previous, [id]: "" }));
    try { await onAction(id, action); }
    catch { setLocalErrors(previous => ({ ...previous, [id]: "Action failed. Please refresh and try again." })); }
    finally { inFlight.current.delete(id); }
  }, [onAction]);
  const requestAction = useCallback((id: string, action: Action) => {
    confirmationTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    confirmationRef.current = {id, action};
    setConfirmation(confirmationRef.current);
  }, []);
  const confirmAction = useCallback((id: string, action: Action) => {
    if (confirmationRef.current?.id !== id || confirmationRef.current.action !== action) return;
    confirmationRef.current = null;
    setConfirmation(null);
    void act(id, action);
  }, [act]);
  useEffect(() => {
    if (confirmation && (!items.some(item => item.id === confirmation.id && item.pending) || busyIds.has(confirmation.id))) { confirmationRef.current = null; setConfirmation(null); }
  }, [confirmation, items, busyIds]);
  const review = useCallback((item: OrgNotification) => {
    close();
    onReview?.(item);
  }, [close, onReview]);
  const refresh = async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshing(true);
    try { await onRefresh(); }
    catch { setAnnouncement("Notifications could not be refreshed. Please try again."); }
    finally { refreshInFlight.current = false; setRefreshing(false); }
  };
  const selectGroup = (selected: Group) => {
    if (selected === group) return;
    confirmationRef.current = null;
    setConfirmation(null);
    setGroup(selected);
    setLimit(PAGE_SIZE);
  };
  const reveal = (selected?: Group) => {
    if (selected) selectGroup(selected);
    setHasOpened(true);
    setToast(null);
    setOpen(true);
  };

  // Keep the visible card tree stable during timestamp-only polls and launcher updates.
  // Lazily create it on first open, then retain it so closing transitions and scroll position stay smooth.
  const cards = useMemo(() => hasOpened ? grouped[group].slice(0, limit).map(item =>
    <NotificationCard key={item.id} item={item} programOpen={item.pending && programs.has(item.id)} busy={busyIds.has(item.id)} error={actionErrors[item.id] || localErrors[item.id]} confirmation={confirmation?.id === item.id ? confirmation.action : undefined} onCancel={cancelAction} onConfirm={confirmAction} onAction={requestAction} onReview={onReview ? review : undefined} onReviewIntent={onReviewIntent} />
  ) : null, [hasOpened, grouped, programs, group, limit, busyIds, actionErrors, localErrors, confirmation, cancelAction, confirmAction, requestAction, onReview, onReviewIntent, review]);

  return (
    <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-40 max-w-[calc(100vw-2rem)] text-left">
      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {announcement}
      </p>
      {toast && !open && (
        <div
          data-notification-preview
          className="absolute bottom-16 right-0 flex w-80 max-w-[calc(100vw-2rem)] items-start gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
        >
          <button
            type="button"
            className="min-w-0 flex-1 text-left"
            onClick={() =>
              reveal(
                toast.kind === "resume" ? "entries" : "help",
              )
            }
          >
            <span className="block text-xs font-semibold text-slate-900">
              {toast.kind === "resume"
                ? "Re-entry request"
                : toast.fromApp
                  ? "Program still open"
                  : "Help request"}
            </span>
            <span className="mt-1 block truncate text-sm text-slate-600">
              {toast.person || toast.loginId || "Participant"}
            </span>
            <span className="mt-1 block text-xs text-slate-500">
              Open notifications to review
            </span>
          </button>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification preview; keep in drawer"
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      <section
        id={panelId}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-hidden={!open}
        inert={!open}
        className={`absolute bottom-16 right-0 flex h-[min(38rem,calc(100dvh-7rem))] w-96 max-w-[calc(100vw-2rem)] origin-bottom-right flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-2xl transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none ${open ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-3 scale-[0.98] opacity-0"}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
          <div>
            <h2 id={titleId} className="text-sm font-semibold text-slate-900">
              Notifications
            </h2>
            <p className="text-xs text-slate-500">
              {attentionCount} awaiting review · this visit
            </p>
            <p className="text-[11px] text-slate-500">
              {updatedAt
                ? `Last checked ${checkedTime}`
                : "Waiting for first update"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={loading || refreshing}
              onClick={() => void refresh()}
              aria-label="Refresh notifications"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading || refreshing ? "animate-spin motion-reduce:animate-none" : ""}`}
                aria-hidden="true"
              />
            </button>
            <button
              ref={closeButton}
              type="button"
              onClick={close}
              aria-label="Close notifications"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <OrgTabs
          id={panelId}
          label="Notification groups"
          tabs={GROUPS}
          active={group}
          onSelect={selectGroup}
          className="gap-1 border-b border-slate-200 bg-white px-2"
          tabClassName="flex-1 px-2"
        >
          {(value) => (
            <>
              {LABELS[value]}{" "}
              <span className="tabular-nums">{grouped[value].length}</span>
            </>
          )}
        </OrgTabs>
        {errors.length > 0 && (
          <div className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <p className="font-medium">
              Some updates could not be loaded. Showing available notifications.
            </p>
            {errors.map((error, index) => (
              <p key={`${index}:${error}`} className="mt-1 break-words">
                {error}
              </p>
            ))}
          </div>
        )}
        {GROUPS.map((value) => (
          <OrgTabPanel
            key={value}
            id={panelId}
            value={value}
            active={group}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 [scrollbar-gutter:stable]"
          >
            {group === value && (
              <>
                {group === "entries" && (
                  <div className="mb-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Entry requests
                    </h3>
                    <p className="text-xs text-slate-500">
                      Participants waiting for permission to re-enter. Each
                      decision needs confirmation.
                    </p>
                  </div>
                )}
                {group === "records" && (
                  <p className="mb-3 text-xs leading-relaxed text-slate-500">
                    Written by the exam app. Nobody is waiting for an answer
                    here. The number depends on the computer and the app
                    version and says nothing by itself.
                  </p>
                )}
                {grouped[group].length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    {loading
                      ? "Loading notifications…"
                      : group === "history"
                        ? "Handled requests stay here during this visit."
                        : group === "entries"
                          ? "No entry requests waiting."
                          : "No notifications in this group."}
                  </div>
                ) : (
                  <ul
                    className="space-y-2"
                    aria-label={`${LABELS[group]} notifications`}
                  >
                    {cards}
                  </ul>
                )}
                {grouped[group].length > limit && (
                  <button
                    type="button"
                    onClick={() => setLimit((value) => value + PAGE_SIZE)}
                    className={`mt-3 w-full bg-white ${buttonClass}`}
                  >
                    Show more ({grouped[group].length - limit} remaining)
                  </button>
                )}
              </>
            )}
          </OrgTabPanel>
        ))}
      </section>
      <button
        ref={launcher}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        aria-label={`${open ? "Close" : "Open"} notifications, ${attentionCount} awaiting review`}
        onClick={() => (open ? close() : reveal())}
        className="ml-auto flex h-12 items-center gap-2 rounded-full bg-slate-900 px-4 text-sm font-medium text-white shadow-lg transition-colors hover:bg-slate-800 motion-reduce:transition-none"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        <span>Notifications</span>
        {attentionCount > 0 && (
          <span className="min-w-5 rounded-full bg-emerald-400 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-slate-950">
            {attentionCount > 99 ? "99+" : attentionCount}
          </span>
        )}
      </button>
    </div>
  );
}
