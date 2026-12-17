export type Token = { text: string; kind: "plain" | "keyword" | "type" | "call" | "string" | "number" | "comment" | "name" };

const KEYWORDS = new Set("using namespace int long char bool void auto for while if else return const continue break struct greater".split(" "));
const TYPES = new Set("std vector deque pair string priority_queue ios".split(" "));
const PATTERN = /(\/\/.*)|(#\w+)|(<[\w/+]+(?:\.h)?>)(?=\s*$)|("(?:\\.|[^"])*"|'(?:\\.|[^'])*')|(\b\d+(?:LL)?\b)|([A-Za-z_]\w*)|(\s+|.)/gm;

/** Just enough C++ colouring for the example solutions. One array per line. */
export function highlight(source: string): Token[][] {
  return source.split("\n").map((line) => {
    const tokens: Token[] = [];
    for (const match of line.matchAll(PATTERN)) {
      const [text, comment, directive, header, literal, number, word] = match;
      const after = line.slice(match.index + text.length);
      const kind: Token["kind"] = comment ? "comment"
        : directive ? "plain"
        : header || literal ? "string"
        : number ? "number"
        : word ? (KEYWORDS.has(word) ? "keyword" : TYPES.has(word) ? "type" : /^\(/.test(after) ? "call" : "name")
        : "plain";
      const last = tokens.at(-1);
      if (last && last.kind === kind) last.text += text;
      else tokens.push({ text, kind });
    }
    return tokens;
  });
}
