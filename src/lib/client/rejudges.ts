import { reportOrgResponse, startOrgPolling } from "./orgPolling.ts";

/** One rejudge, as `GET /rejudges` reports it. The five counts below `total`
 *  add up to it. */
export type RejudgeProgress = {
  uid: string;
  reason: string;
  total: number;
  waiting: number;
  judging: number;
  done: number;
  failed: number;
  already_queued: number;
  finished: boolean;
};

/** The answer to starting one. An older API sends only `queued`. */
export type RejudgeStarted = {
  rejudge_uid?: string;
  queued?: number;
  already_queued?: number;
  failed?: number;
  warning?: string;
};

const n = (value: number) => value.toLocaleString("en-US");

export function startedText({
  queued = 0,
  already_queued: already = 0,
  failed = 0,
}: RejudgeStarted): string {
  return (
    [
      queued > 0 && `${n(queued)} queued, verdicts update as they finish`,
      already > 0 && `${n(already)} already in the queue`,
      failed > 0 && `${n(failed)} could not be queued`,
    ]
      .filter(Boolean)
      .join(" \u00b7 ") || "nothing matched"
  );
}

export function progressText(row: RejudgeProgress): string {
  const counts = [
    `${n(row.done)} of ${n(row.total - row.already_queued)} judged`,
    row.waiting > 0 && `${n(row.waiting)} waiting to be sent`,
    row.judging > 0 && `${n(row.judging)} with the judges`,
    row.failed > 0 && `${n(row.failed)} failed`,
    row.already_queued > 0 && `${n(row.already_queued)} already in the queue`,
  ].filter(Boolean);
  return `Rejudge${row.reason ? ` (${row.reason})` : ""}${row.finished ? " finished" : ""}: ${counts.join(" \u00b7 ")}`;
}

/**
 * Follow a contest's rejudges until none is unfinished, reading only while the
 * page is visible. `update` gets the unfinished ones and any that finished
 * while followed; `started` names one to show however quickly it finished.
 *
 * An API without the route answers 404, and a role that may not rejudge gets
 * 403. Both mean there is nothing to show, not that something went wrong.
 */
export function followRejudges(
  contestUid: string,
  update: (rows: RejudgeProgress[]) => void,
  onFinished: () => void,
  started?: string,
  intervalMs = 10_000,
): () => void {
  const followed = new Set(started ? [started] : []);
  let stopped = false;
  const stop = startOrgPolling(async () => {
    const response = await fetch(
      `/api/org/contests/${encodeURIComponent(contestUid)}/rejudges`,
      { cache: "no-store" },
    );
    if (stopped) return;
    reportOrgResponse(response.status);
    if (response.status === 404 || response.status === 403) return end();
    if (!response.ok) return false;
    const rows = (await response.json()) as RejudgeProgress[];
    if (stopped) return;
    if (!Array.isArray(rows)) return end();
    for (const row of rows) if (!row.finished) followed.add(row.uid);
    update(rows.filter((row) => followed.has(row.uid)));
    if (rows.some((row) => !row.finished)) return;
    end();
    if (followed.size > 0) onFinished();
  }, intervalMs);
  function end() {
    stopped = true;
    stop();
  }
  return end;
}
