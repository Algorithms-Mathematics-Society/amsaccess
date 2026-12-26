"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { useConfirm, type ConfirmOptions } from "./ConfirmDialog";

/**
 * The bin at the end of a row: asks in the console's dialog, sends one
 * request, and keeps the server's reason below the button so the person can
 * read it and try again.
 *
 * Put `data-row` and `tabIndex={-1}` on rows that lie next to each other: when
 * the row leaves the page, keyboard focus moves to its neighbour, or to
 * `list` when there is none.
 */
export function RemoveButton({
  label,
  hint = label,
  question,
  url,
  onDone,
  onRefused,
  list,
  className = "",
  iconClassName = "h-3.5 w-3.5",
}: {
  /** What the button does and to whom, for a screen reader. */
  label: string;
  hint?: string;
  question: Pick<ConfirmOptions, "title" | "body" | "confirmLabel">;
  url: string;
  /** Reads the list again. The button stays locked until it has. */
  onDone: () => void | Promise<unknown>;
  /** For a row that cannot wrap: shows the reason elsewhere. "" clears it. */
  onRefused?: (reason: string) => void;
  list: RefObject<HTMLElement | null>;
  className?: string;
  iconClassName?: string;
}) {
  const [dialog, confirm] = useConfirm();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const refused = onRefused ?? setReason;
  const running = useRef(false);
  const root = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const node = root.current;
    // Still in the page at this point, so the row and its neighbours are known.
    return () => {
      if (!node?.contains(document.activeElement)) return;
      const row = node.closest("[data-row]");
      const next =
        row?.nextElementSibling ??
        row?.previousElementSibling ??
        // An outer element: it is not set yet when this effect starts.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        list.current;
      (next as HTMLElement | null)?.focus();
    };
  }, [list]);

  async function remove(button: HTMLButtonElement) {
    if (running.current) return;
    // Safari does not focus a button that is pressed with the mouse, and the
    // dialog gives the focus back to whatever had it.
    button.focus();
    if (!(await confirm({ ...question, danger: true })) || running.current)
      return;
    running.current = true;
    setBusy(true);
    refused("");
    const res = await fetch(url, { method: "DELETE" }).catch(() => null);
    if (!res) {
      refused(
        "No answer from the server. Check your connection, then try again.",
      );
    } else if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      refused(data.error ?? "The server refused this. Try again.");
    }
    // 404: somebody else was faster, so this row is out of date.
    if (res?.ok || res?.status === 404) await onDone();
    running.current = false;
    setBusy(false);
  }

  return (
    // No box of its own: the parts take their place in the row, which has to be
    // a flex box that wraps, or show the reason itself with `onRefused`.
    <span ref={root} className="contents">
      <button
        type="button"
        onClick={(event) => void remove(event.currentTarget)}
        // Not `disabled`: that would drop keyboard focus while it runs.
        aria-disabled={busy}
        aria-label={label}
        title={hint}
        className={`grid min-h-[24px] min-w-[24px] place-items-center rounded text-slate-500 transition hover:bg-red-50 hover:text-red-600 aria-disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px] ${className}`}
      >
        {busy ? (
          <Loader2 className={`animate-spin ${iconClassName}`} />
        ) : (
          <Trash2 className={iconClassName} />
        )}
      </button>
      {reason && (
        // On a line of its own, so no button of the row moves.
        <span
          role="alert"
          className="order-last w-full text-right text-xs text-amber-700"
        >
          {reason}
        </span>
      )}
      {dialog}
    </span>
  );
}
