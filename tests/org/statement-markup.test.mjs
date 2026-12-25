import test from "node:test";
import assert from "node:assert/strict";
import { app } from "../helpers/app.mjs";
import { renderStatementHtml } from "../../src/lib/problemStatement.ts";

// A statement is written by somebody else. Whatever stands in it, the page may
// get only the elements and attributes our renderers use themselves.
const { MarkdownPreview } = app().load("components/MarkdownPreview.tsx");
const ASSET = "/api/org/problems/p/versions/v/assets/abc";
const statement = (md) =>
  renderStatementHtml(md, (path) => (path === "figure.png" ? ASSET : null));
const preview = (value) =>
  MarkdownPreview({ value }).props.dangerouslySetInnerHTML.__html;
const RENDERERS = { statement, preview };

const words = (text) => new Set(text.split(" "));
const TAGS = words(
  "a button code div em h1 h2 h3 h4 img li p pre span strong table tbody td th thead tr ul",
);
const ATTRS = words(
  "alt aria-hidden aria-label class data-copy-key data-copy-sample href rel role scope src style tabindex target title type",
);
/** KaTeX draws roots and wide accents with these. */
const DRAWING = {
  svg: words("xmlns width height viewBox preserveAspectRatio style class"),
  path: words("d"),
  line: words("x1 y1 x2 y2 stroke-width"),
};

const ELEMENT = /<(\/?)([a-z0-9]+)((?: [A-Za-z0-9-]+="[^"<>]*")*)( \/|\/)?>/g;
const ATTRIBUTE = / ([A-Za-z0-9-]+)="([^"]*)"/g;

/** Reads HTML as strictly as ours is written, and says what does not belong. */
function wrongWith(html) {
  const open = [];
  const wrong = [];
  const text = html.replace(ELEMENT, (_all, close, tag, attrs, alone) => {
    const allowed = DRAWING[tag] ?? (TAGS.has(tag) ? ATTRS : null);
    if (!allowed) wrong.push(`element ${tag}`);
    for (const [, name, value] of attrs.matchAll(ATTRIBUTE)) {
      if (!allowed?.has(name)) wrong.push(`attribute ${name}`);
      if (name === "href" && !/^https?:\/\//.test(value))
        wrong.push(`link ${value}`);
      if (name === "src" && !/^(https?:\/\/|data:image\/|\/)/.test(value))
        wrong.push(`picture ${value}`);
    }
    if (!close && !alone) open.push(tag);
    if (close && open.pop() !== tag) wrong.push(`closed ${tag}`);
    return "";
  });
  if (open.length) wrong.push(`left open ${open.join(" ")}`);
  if (/[<>"]/.test(text)) wrong.push("a sign that was not escaped");
  return wrong.join(", ");
}

test("the reader of this test sees what does not belong", () => {
  for (const bad of [
    '<img src="/a" onerror="x" />',
    "<script>1</script>",
    "<p>a",
    '<p>"</p>',
    '<img alt="<b>" />',
    '<a href="javascript:1">x</a>',
    "<p onx=1>a</p>",
  ])
    assert.notEqual(wrongWith(bad), "", bad);
  assert.equal(
    wrongWith('<p class="a">a &lt; b</p><img src="/a" alt="" />'),
    "",
  );
});

test("a link inside the text of a picture stays the text of the picture", () => {
  for (const url of ["data:image/png,x", "https://e.invalid/a.png"])
    for (const [name, render] of Object.entries(RENDERERS)) {
      const html = render(
        "![[t](" + url + ")](https://e.invalid/onerror=x`1`)",
      );
      assert.equal(wrongWith(html), "", `${name}: ${html}`);
      assert.doesNotMatch(html, /<[^>]*onerror/, name);
      // The picture ends at its own bracket; the rest is a line of text.
      assert.match(html, /alt="\[t"/, name);
    }
});

test("nothing in a statement becomes an element or an attribute of its own", () => {
  // Pieces that mean something to one of the two renderers, nested and mixed.
  // The numbers come from a fixed start, so a failure can be repeated.
  let state = 20261225;
  const random = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * n);
  };
  const pick = (list) => list[random(list.length)];
  const TICK = "`";
  const FENCE = "\n" + TICK.repeat(3) + "\n";
  const PIECES = [
    "![",
    "[",
    "]",
    "](",
    "(",
    ")",
    "https://e/",
    "data:image/png,",
    "/a",
    "onx=1",
    "onerror=z//",
    TICK,
    TICK + TICK,
    FENCE,
    "**",
    "*",
    "$",
    "$$",
    "\\",
    " ",
    "'",
    '"',
    "<",
    "<img onx=1>",
    "<script>",
    ">",
    "&",
    "&#34;",
    "&quot;",
    "t",
    "|",
    "\n",
    "\n|--|--|\n",
    "# ",
    "- ",
    "@@KMATH0@@",
    "@@KCODE0@@",
    "\\text{",
    "}",
    "{",
    "\\href{javascript:1}{",
    "\\sqrt{",
    "\\htmlData{a=b}{",
    "figure.png",
    "javascript:1",
  ];
  const URLS = [
    "https://e/onx=1",
    "data:image/png,x",
    "/a",
    "figure.png",
    "javascript:1",
    "$x$",
    "https://e/" + TICK + "!" + TICK + "onx=1",
    "https://e/**onx=1**",
  ];
  const some = (n) =>
    Array.from({ length: random(n) }, () => pick(PIECES)).join("");
  const nested = (depth) => {
    const inner = () =>
      depth < 3 && random(10) < 7 ? nested(depth + 1) : some(3);
    return pick([
      () => "![" + inner() + "](" + pick(URLS) + ")",
      () => "[" + inner() + "](" + pick(URLS) + ")",
      () => "**" + inner() + "**",
      () => "*" + inner() + "*",
      () => TICK + inner() + TICK,
      () => "$" + inner() + "$",
      () =>
        "| " + inner() + " | " + inner() + " |\n|--|--|\n| " + inner() + " |",
      () => inner() + inner(),
    ])();
  };
  for (let i = 0; i < 20_000; i++) {
    const md = random(4) ? nested(0) + nested(0) : some(14);
    for (const [name, render] of Object.entries(RENDERERS))
      assert.equal(wrongWith(render(md)), "", `${name}: ${JSON.stringify(md)}`);
  }
});

test("everything a statement can show is still shown", () => {
  const cases = [
    [
      "**bold** and *it* and ***both***",
      "<strong>bold</strong> and <em>it</em> and <em><strong>both</strong></em>",
    ],
    ["2 x 3 and **a*", "2 x 3 and **a*"],
    ['a < b && c > "d"', "a &lt; b &amp;&amp; c &gt; &quot;d&quot;"],
    ["**a `x` b**", /<strong>a <code class="[^"]+">x<\/code> b<\/strong>/],
    // Stars in code are part of the code.
    ["`a * b * c`", /<code class="[^"]+">a \* b \* c<\/code>/],
    [
      '![a "figure"](https://e.invalid/a.png?x=1&y=2)',
      /<img src="https:\/\/e\.invalid\/a\.png\?x=1&amp;y=2" alt="a &quot;figure&quot;" class="[^"]+" \/>/,
    ],
  ];
  for (const [md, expected] of cases)
    for (const [name, render] of Object.entries(RENDERERS)) {
      const html = render(md);
      if (typeof expected === "string")
        assert.ok(html.includes(`>${expected}</p>`), `${name}: ${html}`);
      else assert.match(html, expected, name);
    }
  assert.match(
    statement("see **[the *site*](https://e.invalid/?a=1&b=*)** now"),
    /see <strong><a href="https:\/\/e\.invalid\/\?a=1&amp;b=\*" target="_blank" rel="noreferrer" class="[^"]+">the <em>site<\/em><\/a><\/strong> now/,
  );
  assert.match(
    statement("[![a](figure.png)](https://e.invalid/)"),
    /<a href="https:\/\/e\.invalid\/"[^>]*><img src="\/api\/org[^>]*\/><\/a>/,
  );
  // This preview never made links; the address stays readable.
  assert.match(
    preview("[site](https://e.invalid/)"),
    /<p>\[site\]\(https:\/\/e\.invalid\/\)<\/p>/,
  );
  // A statement written on Windows has the same headings.
  assert.match(
    preview("## Input\r\n\r\n- n\r\n"),
    /<h2>Input\s*<\/h2><ul [^>]*><li>n\s*<\/li><\/ul>/,
  );
});

test("a copied sample is the sample, sign for sign", () => {
  const sample = 'if (a < b && c > "d") `x`';
  const html = statement("```cpp\n" + sample + "\n```");
  const signs = {
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#096;": "`",
    "&amp;": "&",
  };
  const copied = /data-copy-sample="([^"]*)"/
    .exec(html)[1]
    .replace(/&[a-z0-9#]+;/g, (sign) => signs[sign]);
  assert.equal(copied, sample);
});

test("formulas stand where text stands, and nowhere else", () => {
  assert.match(
    preview("**n** is $n^2$ and\n\n$$\\sum_{i=1}^{n}\ni$$"),
    /<p><strong>n<\/strong> is <span class="katex">.*<\/p><p><span class="katex-display">/s,
  );
  assert.match(
    preview("- $a$\n\n| $b$ | c |\n|---|---|\n| 1 | $d$ |"),
    /<li><span class="katex">.*<th><span class="katex">.*<td><span class="katex">/s,
  );
  assert.match(preview("costs `$5` or `$6`"), /\$5<\/code> or <code[^>]*>\$6/);
  assert.match(preview("![area $x^2$](/a.png)"), /alt="area \$x\^2\$"/);
  assert.match(preview("```\n$x$ never closed"), /<code>\n\$x\$ never closed/);
});

test("a picture path stays on this site", () => {
  assert.match(preview("![a](/figure.png)"), /<img src="\/figure\.png"/);
  for (const path of ["//e.invalid/a.png", "/\\e.invalid/a.png", "/\t/e.invalid/a.png"])
    assert.doesNotMatch(preview(`![a](${path})`), /<img/, path);
});
