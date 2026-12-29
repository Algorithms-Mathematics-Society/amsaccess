"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  UserMinus,
  X,
} from "lucide-react";
import type { MonitorMember, MonitorTeam } from "@/lib/teamMonitor";
import { useConfirm } from "./ConfirmDialog";

/**
 * Editing a drawn round, rather than reading it.
 *
 * The draw is a starting point. Between seeding and the lobby an organizer
 * learns who withdrew, who never replied, and which two people must not be
 * split up — and until these controls existed the only way to act on any of
 * it was SQL against contest.team_members. That is how a 126-person round
 * ended up with one team of three and no record of why.
 *
 * Every control here is refused by the server once anyone has claimed a part,
 * which is the point at which the draw stops being a plan and becomes
 * somebody's work. The panel says so rather than letting the button fail.
 */

type Props = {
  contestUid: string;
  teams: MonitorTeam[];
  teamSize: number;
  canWrite: boolean;
  /** Empty when the round may still be edited; otherwise why it may not. */
  frozenReason: string;
  onChanged: () => void | Promise<void>;
};

const base = `/api/org/contests`;

export function TeamEditor({
  contestUid,
  teams,
  teamSize,
  canWrite,
  frozenReason,
  onChanged,
}: Props) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [newName, setNewName] = useState("");
  const [dialog, confirm] = useConfirm();
  const section = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLElement | null>(null);

  const locked = Boolean(frozenReason) || !canWrite;

  async function call(
    key: string,
    path: string,
    init: RequestInit,
  ): Promise<boolean> {
    if (busy) return false;
    setBusy(key);
    setError("");
    try {
      const response = await fetch(
        `${base}/${encodeURIComponent(contestUid)}/team-round${path}`,
        init,
      );
      if (response.status === 204) {
        await onChanged();
        return true;
      }
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(
          (data as { error?: string } | null)?.error ?? "That did not work.",
        );
        // Somebody else was faster, so the teams shown here are out of date.
        if (response.status === 404) await onChanged();
        return false;
      }
      await onChanged();
      return true;
    } catch {
      setError("That did not work.");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function takeOff(
    team: MonitorTeam,
    person: MonitorMember,
    button: HTMLElement,
  ) {
    if (busy) return;
    // Safari does not focus a button that is pressed with the mouse, and the
    // dialog gives the focus back to whatever had it.
    button.focus();
    const ok = await confirm({
      title: `Take ${person.display_name} off ${team.name}?`,
      body: (
        <>
          <p>
            They stay in this contest, on no team. Until someone claims a part,
            you can add them again: select them on the Participants tab and use
            Move to team. Their rank here can change when you do.
          </p>
          <p>
            To put them on another team, use Move to team instead. That keeps
            their rank.
          </p>
        </>
      ),
      confirmLabel: "Take off team",
      danger: true,
    });
    if (!ok) return;
    card.current = button.closest("article");
    await call(
      `${team.uid}:${person.user_uid}`,
      `/teams/${team.uid}/members/${person.user_uid}`,
      { method: "DELETE" },
    );
  }

  const leaving = (team: MonitorTeam, person: MonitorMember) =>
    busy === `${team.uid}:${person.user_uid}`;

  // The pressed button leaves with the person: go on from the team's name, or
  // from the field that name is edited in, or from the section when the team
  // has gone too.
  useEffect(() => {
    if (busy || !card.current) return;
    const team = card.current;
    card.current = null;
    if (document.activeElement !== document.body) return;
    const name = team.isConnected
      ? team.querySelector<HTMLElement>("h4, input")
      : null;
    (name ?? section.current)?.focus();
  }, [busy]);

  return (
    <section className="space-y-3" aria-label="Team composition">
      {dialog}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 ref={section} tabIndex={-1} className="font-semibold">
            Teams
          </h3>
          <p className="text-sm text-slate-600">
            {teams.length} {teams.length === 1 ? "team" : "teams"} · every team
            needs {teamSize} to publish.
          </p>
        </div>
        {!locked && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              void call("new", "/teams", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ name: newName.trim() }),
              }).then((ok) => ok && setNewName(""));
            }}
          >
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New team name"
              aria-label="New team name"
              className="min-h-9 rounded border border-slate-300 px-2 text-sm"
            />
            <button
              type="submit"
              disabled={Boolean(busy) || !newName.trim()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded bg-slate-900 px-3 text-sm font-medium text-white disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Add team
            </button>
          </form>
        )}
      </div>

      {frozenReason && (
        <p
          role="status"
          className="rounded bg-slate-100 p-3 text-sm text-slate-700"
        >
          {frozenReason} Composition can no longer change.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {teams.map((team) => {
          const short = team.members.length !== teamSize;
          const rankSum = team.members.every((m) => m.seed_rank !== null)
            ? team.members.reduce((sum, m) => sum + (m.seed_rank ?? 0), 0)
            : "not available";
          return (
            <article
              key={team.uid}
              className={`rounded-lg border p-3 ${short ? "border-amber-300 bg-amber-50/40" : "border-slate-200"}`}
            >
              <header className="mb-2 flex items-start justify-between gap-2">
                {renaming === team.uid ? (
                  <form
                    className="flex flex-1 items-center gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void call(team.uid, `/teams/${team.uid}`, {
                        method: "PATCH",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({ name: draftName.trim() }),
                      }).then((ok) => ok && setRenaming(null));
                    }}
                  >
                    <input
                      autoFocus
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      aria-label={`Rename ${team.name}`}
                      className="min-h-8 w-full rounded border border-slate-300 px-2 text-sm"
                    />
                    <button
                      type="submit"
                      aria-label="Save name"
                      disabled={Boolean(busy)}
                      className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Cancel rename"
                      onClick={() => setRenaming(null)}
                      className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </form>
                ) : (
                  <div>
                    <h4 tabIndex={-1} className="font-medium text-slate-900">
                      {team.name} · Rank sum {rankSum}
                    </h4>
                    <p
                      className={`text-xs ${short ? "text-amber-700" : "text-slate-500"}`}
                    >
                      Team #{team.number} · {team.members.length} of {teamSize}
                      {team.members.some((m) => leaving(team, m)) && (
                        // Out of the flow, so nothing moves for it.
                        <span className="absolute whitespace-pre">
                          {" · Removing…"}
                        </span>
                      )}
                    </p>
                  </div>
                )}
                {!locked && renaming !== team.uid && (
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Rename ${team.name}`}
                      onClick={() => {
                        setRenaming(team.uid);
                        setDraftName(team.name);
                      }}
                      className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${team.name}`}
                      title={
                        team.members.length
                          ? "Move its members off first"
                          : `Delete ${team.name}`
                      }
                      disabled={Boolean(busy) || team.members.length > 0}
                      onClick={() =>
                        void call(team.uid, `/teams/${team.uid}`, {
                          method: "DELETE",
                        })
                      }
                      className="rounded p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </span>
                )}
              </header>
              <ul className="space-y-1 text-sm">
                {team.members.map((m) => (
                  <li
                    key={m.user_uid}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="text-slate-700">
                      {m.display_name} · Rank {m.seed_rank ?? "not available"} ·
                      Part {m.part_label ?? "not chosen"}
                    </span>
                    {!locked && (
                      <button
                        type="button"
                        aria-label={`${leaving(team, m) ? "Removing" : "Remove"} ${m.display_name} from ${team.name}`}
                        title={`${leaving(team, m) ? "Removing" : "Remove"} ${m.display_name} from ${team.name}`}
                        // Not `disabled`: that would drop keyboard focus.
                        aria-disabled={Boolean(busy)}
                        onClick={(e) => void takeOff(team, m, e.currentTarget)}
                        className="grid min-h-[24px] min-w-[24px] place-items-center rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 aria-disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
                      >
                        {leaving(team, m) ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <UserMinus className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </li>
                ))}
                {team.members.length === 0 && (
                  <li className="text-xs text-slate-400">
                    Nobody yet. Move people here from the Participants tab.
                  </li>
                )}
              </ul>
            </article>
          );
        })}
      </div>
      {!locked && (
        <p className="text-xs text-slate-500">
          To move someone onto a team, select them on the Participants tab and
          use Move to team — that way you can see who is unplaced.
        </p>
      )}
    </section>
  );
}
