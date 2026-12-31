"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { reportOrgResponse } from "./orgPolling";
import {
  answerFor,
  sendEach,
  toRetry,
  type Answer,
  type Check,
  type SendRow,
} from "./sendEach";

/** An answer that takes longer is looked up in the server's list instead. */
const ANSWER_WITHIN_MS = 30_000;

/** One write of the console, with what its answer means. */
export async function postOnce<T>(
  url: string,
  body?: unknown,
): Promise<{ answer: Answer; data: T | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ANSWER_WITHIN_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    reportOrgResponse(response.status);
    const data = await response.json().catch(() => null);
    const reason: unknown = data?.error;
    return {
      answer: answerFor(
        response.status,
        typeof reason === "string" ? reason : "",
        response.headers.get("Retry-After"),
      ),
      data: response.ok ? data : null,
    };
  } catch {
    return { answer: answerFor(0), data: null };
  } finally {
    clearTimeout(timer);
  }
}

export type SendJob<T> = {
  check: Check<T>;
  send: (item: T) => Promise<Answer>;
  stillNeeded: (item: T) => string;
  after: () => Promise<unknown>;
};
export type SendRun<T> = {
  rows: SendRow<T>[];
  busy: boolean;
  /** Nothing was sent, because the server's list could not be read. */
  unread: boolean;
  /** The server asked to wait: until then (0: it did not say how long). */
  waitUntil: number | null;
};
const RUNNING = { busy: true, unread: false, waitUntil: null };

/** One run at a time. It goes on when the dialog that shows it is closed, and
 *  stops with the page, or when another account signs in. */
export function useSendEach<T>() {
  const [run, setRun] = useState<SendRun<T> | null>(null);
  const job = useRef<SendJob<T> | null>(null);
  const busy = useRef(false);
  const halted = useRef(false);
  const stop = useCallback(() => {
    halted.current = true;
  }, []);

  const go = useCallback(async (rows: SendRow<T>[]) => {
    const current = job.current;
    // The state is a render late for the second of two quick presses.
    if (!current || busy.current || rows.length === 0) return;
    busy.current = true;
    halted.current = false;
    setRun({ rows, ...RUNNING });
    try {
      const result = await sendEach(rows, {
        ...current,
        stopped: () => halted.current,
        onChange: (next) => setRun({ rows: next, ...RUNNING }),
      });
      await current.after().catch(() => {});
      setRun({
        rows: result.rows,
        busy: false,
        unread: !result.checked,
        waitUntil: result.waitMs && Date.now() + result.waitMs,
      });
    } finally {
      busy.current = false;
    }
  }, []);

  const start = useCallback(
    (items: T[], next: SendJob<T>) => {
      if (busy.current) return;
      job.current = next;
      void go(items.map((item) => ({ item, state: "queued", why: "" })));
    },
    [go],
  );
  const retry = useCallback(() => {
    if (!run || Date.now() < (run.waitUntil ?? 0)) return;
    if (toRetry(run.rows).length > 0) void go(run.rows);
  }, [go, run]);
  const clear = useCallback(() => {
    if (!busy.current) setRun(null);
  }, []);

  useEffect(() => {
    window.addEventListener("ams:org-session-reset", stop);
    return () => {
      window.removeEventListener("ams:org-session-reset", stop);
      stop();
    };
  }, [stop]);
  const running = run?.busy ?? false;
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  return { run, start, retry, stop, clear };
}
export type SendEach<T> = ReturnType<typeof useSendEach<T>>;
