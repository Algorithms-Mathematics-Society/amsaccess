import { extractMath } from "@/lib/katex-render";
import { el, inlineMarkup, isOwnPath, isSafeImageUrl, toHtml, type Markup } from "@/lib/markup";

type MarkdownPreviewProps = {
  value: string;
  /** The authoring surfaces are dark; the org console is not. */
  tone?: "dark" | "light";
};

/** A GFM table divider, the `|---|---|` under the header row. */
function isTableDivider(line: string) {
  const t = line.trim();
  if (!t.includes("-") || !t.includes("|")) return false;
  return /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/.test(t);
}

function tableCells(line: string) {
  const t = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return t.split("|").map((cell) => cell.trim());
}

function renderMarkdown(value: string): string {
  // Pull math out before the markdown pass, so `$` and the braces of a formula
  // are never read as markdown. It comes back where text stands, and nowhere
  // else.
  const { masked, split, source } = extractMath(value || "Nothing to preview yet.");
  const lines = masked.split("\n");
  const page: Markup[] = [];
  let code: string | null = null;
  let list: Markup[] | null = null;

  const inline = (text: string) =>
    inlineMarkup(text, {
      code: "rounded bg-white/10 px-1 py-0.5",
      image: "my-3 max-h-72 rounded border border-white/10",
      imageSource: (url) => (isOwnPath(url) || isSafeImageUrl(url) ? url : null),
      text: split,
      plain: source,
    });
  const closeList = () => {
    if (list) page.push(el("ul", { class: "my-3 list-disc space-y-1 pl-5" }, ...list));
    list = null;
  };
  const closeCode = () => {
    if (code !== null)
      page.push(
        el(
          "pre",
          { class: "my-3 overflow-auto rounded border border-white/10 bg-black/40 p-3" },
          el("code", {}, source(code)),
        ),
      );
    code = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      closeList();
      if (code === null) code = "\n";
      else closeCode();
      continue;
    }

    if (code !== null) {
      code += `${line}\n\n`;
      continue;
    }

    if (!line.trim()) {
      closeList();
      continue;
    }

    const heading = /^(#{1,3}) ([^\n]*)$/.exec(line);
    if (heading) {
      closeList();
      page.push(el(`h${heading[1].length}`, {}, ...inline(heading[2])));
      continue;
    }

    if (line.startsWith("- ")) {
      list ??= [];
      list.push(el("li", {}, ...inline(line.slice(2))));
      continue;
    }

    closeList();

    // A table is the one block here that needs the line below it: a row is
    // only a row because a divider follows. Statements lean on these for
    // field and error tables, and without this they rendered as pipes.
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const row = (cells: string[], tag: "th" | "td") =>
        el("tr", {}, ...cells.map((cell) => el(tag, {}, ...inline(cell))));
      const body: Markup[] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes("|") && lines[j].trim()) {
        body.push(row(tableCells(lines[j]), "td"));
        j += 1;
      }
      page.push(
        el(
          "table",
          { class: "my-3 w-full text-left" },
          el("thead", {}, row(tableCells(line), "th")),
          el("tbody", {}, ...body),
        ),
      );
      i = j - 1;
      continue;
    }

    page.push(el("p", {}, ...inline(line)));
  }

  closeList();
  closeCode();
  return toHtml(page);
}

export function MarkdownPreview({
  value,
  tone = "dark",
}: MarkdownPreviewProps) {
  return (
    <div
      className={
        tone === "light"
          ? "markdown-preview markdown-preview-light text-sm leading-relaxed text-slate-700"
          : "markdown-preview rounded border border-white/10 bg-black/25 p-4 text-sm leading-relaxed text-white/75"
      }
      dangerouslySetInnerHTML={{ __html: renderMarkdown(value) }}
    />
  );
}
