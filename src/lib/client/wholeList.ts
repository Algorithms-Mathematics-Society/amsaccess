export type ListPart<T> = {
  rows: T[];
  /** How long the whole list is. Null from an API that does not say. */
  total: number | null;
};

export type WholeList<T> = {
  rows: T[];
  /** Says on screen what is missing, as the start of a sentence. Empty when nothing is. */
  cut: string;
};

export function totalCount(response: Response): number | null {
  const total = parseInt(response.headers.get("X-Total-Count") ?? "", 10);
  return Number.isNaN(total) ? null : total;
}

/**
 * Every row of a staff list, in as many pages as the API needs.
 *
 * An API without pages sends no total. There a list of `most` rows, the length
 * it stops at, is taken as cut short.
 *
 * `known` is for a list that only grows, newest first: the rows of the last
 * read complete the first page when the two meet, and the rest is not read
 * again. When nothing is new the same array comes back.
 */
export async function readWholeList<T extends { uid: string }>(
  page: (offset: number) => Promise<ListPart<T>>,
  { what, most, known = [] }: { what: string; most: number; known?: T[] },
): Promise<WholeList<T>> {
  const first = await page(0);
  let rows = first.rows;
  if (first.total === null)
    return {
      rows,
      cut:
        rows.length >= most
          ? `The server lists at most ${most.toLocaleString()} ${what}`
          : "",
    };
  let total = first.total;
  if (known.length > 0) {
    const old = new Set(known.map((row) => row.uid));
    const added = rows.filter((row) => !old.has(row.uid));
    if (added.length < rows.length && added.length + known.length === total)
      return { rows: added.length === 0 ? known : added.concat(known), cut: "" };
  }
  let longest = total;
  let shrank = false;
  while (rows.length < total) {
    const next = await page(rows.length);
    // A row removed meanwhile moves the rest up by one, past the offset.
    shrank ||= next.total === null || next.total < total;
    total = next.total ?? total;
    longest = Math.max(longest, total);
    const seen = new Set(rows.map((row) => row.uid));
    const added = next.rows.filter((row) => !seen.has(row.uid));
    if (added.length === 0) break;
    rows = rows.concat(added);
  }
  return {
    rows,
    cut:
      rows.length < longest || shrank
        ? `Only ${rows.length.toLocaleString()} of ${longest.toLocaleString()} ${what} could be read just now`
        : "",
  };
}
