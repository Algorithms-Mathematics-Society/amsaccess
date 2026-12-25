/**
 * Reading a problem statement the way the proctor reads it.
 *
 * The section split and the tab list are ported from the proctor's
 * `app/session/contest/components/markdown.ts`. They are duplicated rather
 * than shared because the two apps ship separately -- the proctor bundles its
 * own UI, so a fix here never reaches an installed client -- but the rules
 * must not drift: a statement that shows three tabs in the exam and one here
 * defeats the point of previewing it.
 *
 * The renderer is this app's own. The proctor's emits markup for its design
 * system's dark surface; the console is light, and importing that stylesheet
 * to preview one statement would be a worse trade than rendering twice.
 */

import { el, inlineMarkup, isSafeImageUrl, toHtml, type Markup } from "./markup.ts";

export type ProblemSectionKey = "statement" | "examples" | "constraints";

/** The projection the API serves, which is the candidate-facing subset. */
export type ProblemProjection = {
  title?: string;
  language?: string;
  standard?: string;
  backfilled?: boolean;
  limits?: { cpu_time_ms?: number; wall_time_ms?: number; memory_mb?: number };
  statement?: { markdown?: string };
  samples?: { input?: string; output?: string; explanation?: string }[];
  families?: Record<
    string,
    { graded?: boolean; gate?: boolean; weight?: number; count?: number; present?: boolean }
  >;
  assets?: { path: string; content_type: string; sha256: string; size_bytes: number }[];
  starter?: { filename?: string; source?: string };
  /** "cp" for a Polygon problem judged by cp-judge. */
  judge?: string;
  cp?: {
    interactive?: boolean;
    input_file?: string;
    output_file?: string;
    test_count?: number;
    sample_count?: number;
    subtasks?: { name: string; points: number | null; tests: number[] | number; dependencies?: string[] }[];
    max_score?: number;
    time_limit_ms?: number;
    memory_limit_mb?: number;
    languages?: { id: string; name: string; time_limit_ms: number }[];
  };
};

/**
 * Split a statement into the proctor's three sections.
 *
 * Headings decide: anything matching examples/samples starts the examples
 * section, constraints/limits starts constraints, any other heading returns
 * to the statement. A statement with no headings at all falls back to the
 * whole document, which is why `statement` is never empty.
 */
/** A statement written on Windows arrives with CRLF. Every block rule below
 *  matches to the end of a line, and a trailing carriage return defeats it:
 *  headings and bullets fall through to paragraphs and copied samples carry
 *  the stray character. The proctor's renderer does not care, so neither
 *  may the preview. */
function unixLines(md: string): string {
  return md.replace(/\r\n?/g, "\n");
}

export function splitProblemDescription(source: string): Record<ProblemSectionKey, string> {
  const md = unixLines(source);
  const sections: Record<ProblemSectionKey, string[]> = {
    statement: [],
    examples: [],
    constraints: [],
  };
  let current: ProblemSectionKey = "statement";

  for (const line of md.split("\n")) {
    const heading = /^#{1,4}\s+(.+)$/.exec(line.trim());
    if (heading) {
      const title = heading[1].toLowerCase();
      if (/examples?|samples?/.test(title)) current = "examples";
      else if (/constraints?|limits?/.test(title)) current = "constraints";
      else current = "statement";
    }
    sections[current].push(line);
  }

  return {
    statement: sections.statement.join("\n").trim() || md,
    examples: sections.examples.join("\n").trim(),
    constraints: sections.constraints.join("\n").trim(),
  };
}

/** Statement always; the others only when the split found something. */
export function getAvailableProblemTabs(
  sections: Record<ProblemSectionKey, string>,
): ProblemSectionKey[] {
  return (["statement", "examples", "constraints"] as const).filter(
    (key) => key === "statement" || sections[key].trim().length > 0,
  );
}

export const TAB_LABELS: Record<ProblemSectionKey, string> = {
  statement: "Statement",
  examples: "Examples",
  constraints: "Constraints",
};

/**
 * Maps a statement-relative image path to a URL this app can serve.
 *
 * Statement images are served per asset, not inlined. A relative path in the
 * markdown refers to an asset in the pack. It is shown only when the caller
 * passes a resolver that maps it to the staff asset route; otherwise it is
 * dropped rather than rendered as a broken image. Absolute http(s) and data:
 * images are kept.
 */
export type ImageResolver = (path: string) => string | null;

const inline = (value: string, resolveImage?: ImageResolver) =>
  inlineMarkup(value, {
    code: "rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-slate-800",
    image: "my-3 max-h-80 rounded-lg border border-slate-200",
    link: "text-sky-700 underline",
    imageSource: (url) => (isSafeImageUrl(url) ? url : resolveImage?.(url) ?? null),
  });

/** Split table cells without treating escaped or inline-code pipes as borders. */
function tableCells(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let ticks = 0;
  const source = line.trim();
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === "\\" && source[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (char === "`") {
      let count = 1;
      while (source[i + count] === "`") count++;
      if (!ticks) ticks = count;
      else if (ticks === count) ticks = 0;
      cell += "`".repeat(count);
      i += count - 1;
    } else if (char === "|" && !ticks) {
      cells.push(cell.trim());
      cell = "";
    } else cell += char;
  }
  cells.push(cell.trim());
  if (source.startsWith("|") && cells[0] === "") cells.shift();
  if (source.endsWith("|") && cells.at(-1) === "") cells.pop();
  return cells;
}

/**
 * Markdown to HTML, light theme, with copyable sample blocks.
 *
 * Builds a tree and writes it once (see lib/markup), so no statement content
 * reaches the DOM as markup. Fenced blocks get a copy button, mirroring the
 * proctor's `enhanceSampleBlocks` -- reading a sample you cannot copy is the
 * difference between checking a statement and transcribing it.
 */
export function renderStatementHtml(md: string, resolveImage?: ImageResolver): string {
  const lines = unixLines(md || "").split("\n");
  const page: Markup[] = [];
  let inCode = false;
  let code: string[] = [];
  let list: Markup[] | null = null;
  let blockIndex = 0;

  const closeList = () => {
    if (list) page.push(el("ul", { class: "my-2 list-disc space-y-1 pl-5 text-slate-700" }, ...list));
    list = null;
  };

  const flushCode = () => {
    const body = code.join("\n");
    page.push(
      el(
        "div",
        { class: "group relative my-4" },
        el(
          "button",
          {
            type: "button",
            "data-copy-key": `sample-${blockIndex++}`,
            "data-copy-sample": body,
            class:
              "absolute right-2 top-2 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-600 opacity-0 transition group-hover:opacity-100 hover:bg-slate-50",
          },
          "Copy",
        ),
        el(
          "pre",
          { class: "overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 pr-16" },
          el("code", { class: "font-mono text-[13px] leading-relaxed text-slate-800" }, body),
        ),
      ),
    );
    code = [];
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (line.trim().startsWith("```")) {
      closeList();
      if (inCode) flushCode();
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      code.push(line);
      continue;
    }
    if (!line.trim()) {
      closeList();
      continue;
    }

    const header = tableCells(line);
    const separator = tableCells(lines[index + 1] ?? "");
    if (line.includes("|") && header.length > 0 && header.length === separator.length &&
        separator.every((cell) => /^:?-+:?$/.test(cell))) {
      closeList();
      const alignments = separator.map((cell) =>
        cell.startsWith(":") && cell.endsWith(":") ? "text-center"
          : cell.endsWith(":") ? "text-right" : "text-left",
      );
      const row = (cells: string[], tag: "th" | "td") =>
        el("tr", {}, ...header.map((_, column) =>
          el(
            tag,
            {
              scope: tag === "th" ? "col" : undefined,
              class: `border border-slate-200 px-3 py-2 align-top ${alignments[column]}${tag === "th" ? " bg-slate-50 font-semibold text-slate-900" : " text-slate-700"}`,
            },
            ...inline(cells[column] ?? "", resolveImage),
          )));
      const body: Markup[] = [];
      index++;
      while (index + 1 < lines.length && lines[index + 1].trim() && lines[index + 1].includes("|") &&
             !/^\s*(```|#{1,4}\s)/.test(lines[index + 1])) {
        body.push(row(tableCells(lines[++index]), "td"));
      }
      page.push(
        el(
          "div",
          { class: "my-4 max-w-full overflow-x-auto", role: "region", "aria-label": "Statement table", tabindex: "0" },
          el(
            "table",
            { class: "w-full border-collapse text-sm leading-relaxed" },
            el("thead", {}, row(header, "th")),
            el("tbody", {}, ...body),
          ),
        ),
      );
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      closeList();
      const level = heading[1].length;
      const size =
        level === 1
          ? "mt-6 mb-2 text-lg font-semibold"
          : level === 2
            ? "mt-5 mb-2 text-base font-semibold"
            : "mt-4 mb-1.5 text-sm font-semibold";
      page.push(el(`h${level}`, { class: `${size} text-slate-900` }, ...inline(heading[2], resolveImage)));
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.+)$/.exec(line);
    if (bullet) {
      list ??= [];
      list.push(el("li", {}, ...inline(bullet[1], resolveImage)));
      continue;
    }

    closeList();
    page.push(el("p", { class: "my-2 leading-relaxed text-slate-700" }, ...inline(line, resolveImage)));
  }

  // An unterminated fence still renders its contents rather than dropping them.
  if (inCode && code.length) flushCode();
  closeList();
  return toHtml(page);
}
