"use client";

import { useMemo, useState } from "react";

/** Enough to scan, few enough that a 10,000 person roster stays responsive. */
export const ROWS_PER_PAGE = 200;

/**
 * One page of a list that is already in memory. Searching and filtering still
 * cover every row; only what is drawn is limited. A new `resetKey` (the active
 * filters) starts at the first page, and clearing them returns to the page left.
 */
export function usePagedRows<T>(rows: readonly T[], resetKey = "") {
  const [at, setAt] = useState({ key: resetKey, page: 0 });
  const pages = Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE));
  const page = at.key === resetKey ? Math.min(at.page, pages - 1) : 0;
  const start = page * ROWS_PER_PAGE;
  const shown = useMemo(
    () => (pages === 1 ? rows : rows.slice(start, start + ROWS_PER_PAGE)),
    [rows, pages, start],
  );
  return {
    shown,
    page,
    pages,
    start,
    total: rows.length,
    setPage: (next: number) => setAt({ key: resetKey, page: next }),
  };
}

type Paged = Omit<ReturnType<typeof usePagedRows>, "shown">;

/** Draws nothing for a list that fits on one page. */
export function RowPager({
  paged,
  label,
  note,
}: {
  paged: Paged;
  /** What the buttons move through, for screen readers: "Roster". */
  label: string;
  note?: string;
}) {
  const { page, pages, start, total, setPage } = paged;
  if (pages === 1) return null;
  const button =
    "min-h-8 rounded border border-slate-300 px-3 text-slate-700 hover:border-slate-900 disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px]";
  return (
    <nav
      aria-label={`${label} pages`}
      className="my-2 flex flex-wrap items-center gap-3 text-xs tabular-nums text-slate-600"
    >
      <button
        type="button"
        className={button}
        disabled={page === 0}
        onClick={() => setPage(page - 1)}
      >
        Previous
      </button>
      <span>
        {(start + 1).toLocaleString()} to{" "}
        {Math.min(start + ROWS_PER_PAGE, total).toLocaleString()} of{" "}
        {total.toLocaleString()}
      </span>
      <button
        type="button"
        className={button}
        disabled={page === pages - 1}
        onClick={() => setPage(page + 1)}
      >
        Next
      </button>
      {note && <span className="text-slate-500">{note}</span>}
    </nav>
  );
}
