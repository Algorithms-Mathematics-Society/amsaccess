import { extractMath } from "@/lib/katex-render";

type MarkdownPreviewProps = {
  value: string;
  /** The authoring surfaces are dark; the org console is not. */
  tone?: "dark" | "light";
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttribute(value: string) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

function isSafeImageUrl(value: string) {
  if (!value || /[\s"'<>]/.test(value)) return false;
  if (value.startsWith("/")) return true;
  if (value.startsWith("data:image/")) return true;

  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function inlineMarkdown(value: string) {
  return value
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt: string, url: string) => {
      if (!isSafeImageUrl(url)) return "";
      return `<img src="${escapeAttribute(url)}" alt="${escapeAttribute(alt)}" class="my-3 max-h-72 rounded border border-white/10" />`;
    })
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, '<code class="rounded bg-white/10 px-1 py-0.5">$1</code>');
}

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

function renderMarkdown(value: string) {
  const lines = escapeHtml(value || "Nothing to preview yet.").split("\n");
  const html: string[] = [];
  let inCode = false;
  let listOpen = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      if (listOpen) {
        html.push("</ul>");
        listOpen = false;
      }
      html.push(inCode ? "</code></pre>" : '<pre class="my-3 overflow-auto rounded border border-white/10 bg-black/40 p-3"><code>');
      inCode = !inCode;
      continue;
    }

    if (inCode) {
      html.push(`${line}\n`);
      continue;
    }

    if (!line.trim()) {
      if (listOpen) {
        html.push("</ul>");
        listOpen = false;
      }
      continue;
    }

    if (line.startsWith("### ")) {
      if (listOpen) {
        html.push("</ul>");
        listOpen = false;
      }
      html.push(`<h3>${inlineMarkdown(line.slice(4))}</h3>`);
      continue;
    }

    if (line.startsWith("## ")) {
      if (listOpen) {
        html.push("</ul>");
        listOpen = false;
      }
      html.push(`<h2>${inlineMarkdown(line.slice(3))}</h2>`);
      continue;
    }

    if (line.startsWith("# ")) {
      if (listOpen) {
        html.push("</ul>");
        listOpen = false;
      }
      html.push(`<h1>${inlineMarkdown(line.slice(2))}</h1>`);
      continue;
    }

    if (line.startsWith("- ")) {
      if (!listOpen) {
        html.push('<ul class="my-3 list-disc space-y-1 pl-5">');
        listOpen = true;
      }
      html.push(`<li>${inlineMarkdown(line.slice(2))}</li>`);
      continue;
    }

    if (listOpen) {
      html.push("</ul>");
      listOpen = false;
    }

    // A table is the one block here that needs the line below it: a row is
    // only a row because a divider follows. Statements lean on these for
    // field and error tables, and without this they rendered as pipes.
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableDivider(lines[i + 1])
    ) {
      const head = tableCells(line);
      const body: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes("|") && lines[j].trim()) {
        body.push(tableCells(lines[j]));
        j += 1;
      }
      html.push('<table class="my-3 w-full text-left">');
      html.push("<thead><tr>");
      for (const cell of head) html.push(`<th>${inlineMarkdown(cell)}</th>`);
      html.push("</tr></thead><tbody>");
      for (const row of body) {
        html.push("<tr>");
        for (const cell of row) html.push(`<td>${inlineMarkdown(cell)}</td>`);
        html.push("</tr>");
      }
      html.push("</tbody></table>");
      i = j - 1;
      continue;
    }

    html.push(`<p>${inlineMarkdown(line)}</p>`);
  }

  if (listOpen) html.push("</ul>");
  if (inCode) html.push("</code></pre>");

  return html.join("\n");
}

export function MarkdownPreview({
  value,
  tone = "dark",
}: MarkdownPreviewProps) {
  // Pull math out before the markdown pass (so `$` survives escaping), then
  // re-inject the rendered KaTeX into the final HTML.
  const { masked, reinject } = extractMath(value || "");
  return (
    <div
      className={
        tone === "light"
          ? "markdown-preview markdown-preview-light text-sm leading-relaxed text-slate-700"
          : "markdown-preview rounded border border-white/10 bg-black/25 p-4 text-sm leading-relaxed text-white/75"
      }
      dangerouslySetInnerHTML={{ __html: reinject(renderMarkdown(masked)) }}
    />
  );
}
