/**
 * Statement text to HTML, for the pages that show one.
 *
 * A statement is written by somebody else, often outside this organization. So
 * no renderer here puts text and tags into one string and then works on that
 * string. It builds a tree in which every tag and attribute name comes from
 * our own code, and `toHtml` writes the tree once, escaping every text once.
 */

export type Markup =
  | string
  | { tag: string; attrs: Record<string, string>; children: Markup[] }
  /** Finished HTML. Only for what KaTeX made. */
  | { html: string };

/** An element. Attributes without a value are left out. */
export function el(
  tag: string,
  attrs: Record<string, string | undefined> = {},
  ...children: Markup[]
): Markup {
  const given = Object.entries(attrs).filter(
    (attr): attr is [string, string] => attr[1] !== undefined,
  );
  return { tag, attrs: Object.fromEntries(given), children };
}

const ESCAPED: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#039;",
  "`": "&#096;",
};
const escapeHtml = (text: string) => text.replace(/[&<>"'`]/g, (char) => ESCAPED[char]);

export function toHtml(node: Markup | Markup[]): string {
  if (Array.isArray(node)) return node.map(toHtml).join("");
  if (typeof node === "string") return escapeHtml(node);
  if ("html" in node) return node.html;
  const attrs = Object.entries(node.attrs)
    .map(([name, value]) => ` ${name}="${escapeHtml(value)}"`)
    .join("");
  if (node.tag === "img") return `<img${attrs} />`;
  return `<${node.tag}${attrs}>${toHtml(node.children)}</${node.tag}>`;
}

/** An address a statement may load a picture from by itself. */
export function isSafeImageUrl(value: string): boolean {
  if (!value || /[\s"'<>]/.test(value)) return false;
  if (value.startsWith("data:image/")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** A path on this site. A browser reads `//host` and `/\host` as another one. */
export function isOwnPath(value: string): boolean {
  if (!value.startsWith("/") || /[\s"'<>]/.test(value)) return false;
  const here = "https://here.invalid";
  try {
    return new URL(value, here).origin === here;
  } catch {
    return false;
  }
}

/** Only http(s): no other address has a use in a statement. */
const isSafeLink = (url: string) => /^https?:\/\//.test(url) && !/[\s"'<>]/.test(url);

export type InlineStyle = {
  /** Class names for the parts that have some. */
  code: string;
  image: string;
  /** Without one, a link stays as it was written. */
  link?: string;
  /** Where a picture is loaded from; null leaves the picture out. */
  imageSource: (url: string) => string | null;
  /** Finishes plain text, such as text that holds formulas. */
  text?: (text: string) => Markup[];
  /** The same for text that must stay text: code and attributes. */
  plain?: (text: string) => string;
};

const CODE = /`([^`]+)`/y;
const IMAGE = /!\[([^\]]*)\]\(([^)]+)\)/y;
// A picture may stand in the text of a link.
const LINK = /\[((?:!\[[^\]]*\]\([^)]+\)|(?!!\[[^\]]*\]\([^)]+\))[^\]])+)\]\(([^)]+)\)/y;

function matchAt(pattern: RegExp, text: string, at: number) {
  pattern.lastIndex = at;
  return pattern.exec(text);
}

/**
 * One line of statement text: code, pictures, links, bold and italics.
 *
 * Read from left to right, and what was read is never read again. Code comes
 * first: nothing inside it is anything but code.
 */
export function inlineMarkup(line: string, style: InlineStyle): Markup[] {
  const plain = style.plain ?? ((text: string) => text);

  /** Code, a picture or a link that begins here and is one unit. */
  const unitAt = (at: number): { end: number; nodes: Markup[] } | null => {
    if (line[at] === "`") {
      const code = matchAt(CODE, line, at);
      if (!code) return null;
      return { end: CODE.lastIndex, nodes: [el("code", { class: style.code }, plain(code[1]))] };
    }
    if (line[at] === "!") {
      const image = matchAt(IMAGE, line, at);
      if (!image) return null;
      const end = IMAGE.lastIndex;
      const src = style.imageSource(plain(image[2]));
      if (!src) return { end, nodes: [] };
      return { end, nodes: [el("img", { src, alt: plain(image[1]), class: style.image })] };
    }
    if (line[at] === "[" && style.link) {
      const link = matchAt(LINK, line, at);
      if (!link) return null;
      const end = LINK.lastIndex;
      // A link holds no further link.
      const label = inlineMarkup(link[1], { ...style, link: undefined });
      const href = plain(link[2]);
      if (!isSafeLink(href)) return { end, nodes: label };
      const attrs = { href, target: "_blank", rel: "noreferrer", class: style.link };
      return { end, nodes: [el("a", attrs, ...label)] };
    }
    return null;
  };

  /** Where the next star after `from` is, past units and, in italics, bold. */
  const nextStar = (from: number, pastBold: boolean): number => {
    for (let at = from; at < line.length; ) {
      if (line[at] === "*") {
        const bold = pastBold ? boldAt(at) : -1;
        if (bold < 0) return at;
        at = bold + 2;
      } else at = unitAt(at)?.end ?? at + 1;
    }
    return -1;
  };
  /** Where the bold text that begins at `at` ends, or -1. */
  const boldAt = (at: number): number => {
    if (!line.startsWith("**", at)) return -1;
    const end = nextStar(at + 2, false);
    return end > at + 2 && line.startsWith("**", end) ? end : -1;
  };

  const read = (from: number, to: number): Markup[] => {
    const nodes: Markup[] = [];
    let text = "";
    const flush = () => {
      if (text) nodes.push(...(style.text?.(text) ?? [text]));
      text = "";
    };
    for (let at = from; at < to; ) {
      const unit = unitAt(at);
      if (unit) {
        flush();
        nodes.push(...unit.nodes);
        at = unit.end;
        continue;
      }
      if (line[at] === "*") {
        const bold = boldAt(at);
        const italic = bold < 0 && !text.endsWith("*") ? nextStar(at + 1, true) : -1;
        const end = bold >= 0 ? bold : italic > at + 1 ? italic : -1;
        if (end >= 0) {
          const mark = bold >= 0 ? 2 : 1;
          flush();
          nodes.push(el(mark === 2 ? "strong" : "em", {}, ...read(at + mark, end)));
          at = end + mark;
          continue;
        }
      }
      text += line[at++];
    }
    flush();
    return nodes;
  };
  return read(0, line.length);
}
