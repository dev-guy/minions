// Indentation stops growing here, so deeply nested input can't multiply the
// size of the output.
const MAX_INDENT_DEPTH = 100;

const isSpace = (char: string | undefined) =>
  char === " " || char === "\n" || char === "\r" || char === "\t";

// The offset just past the string that opens at `start`.
function stringEnd(source: string, start: number) {
  let quote = start;
  for (;;) {
    quote = source.indexOf('"', quote + 1);
    let slashes = 0;
    while (source[quote - 1 - slashes] === "\\") slashes++;
    if (slashes % 2 === 0) return quote + 1;
  }
}

// Expects valid JSON.
function indent(source: string) {
  const parts: string[] = [];
  let depth = 0;
  const newline = () =>
    `\n${"  ".repeat(Math.min(Math.max(depth, 0), MAX_INDENT_DEPTH))}`;
  let at = 0;
  while (at < source.length) {
    const char = source[at]!;
    if (isSpace(char)) {
      at++;
    } else if (char === '"') {
      const end = stringEnd(source, at);
      parts.push(source.slice(at, end));
      at = end;
    } else if (char === "{" || char === "[") {
      let next = at + 1;
      while (isSpace(source[next])) next++;
      if (source[next] === "}" || source[next] === "]") {
        parts.push(char, source[next]!);
        at = next + 1;
      } else {
        depth++;
        parts.push(char, newline());
        at = next;
      }
    } else if (char === "}" || char === "]") {
      depth--;
      parts.push(newline(), char);
      at++;
    } else if (char === ",") {
      parts.push(char, newline());
      at++;
    } else if (char === ":") {
      parts.push(": ");
      at++;
    } else {
      let end = at + 1;
      while (
        end < source.length &&
        !isSpace(source[end]) &&
        !",]}".includes(source[end]!)
      )
        end++;
      parts.push(source.slice(at, end));
      at = end;
    }
  }
  return parts.join("");
}

// Indents JSON by moving only its whitespace. JSON.stringify would round large
// numbers, drop repeated keys and reorder numeric ones. Text that isn't valid
// JSON comes back unchanged, with the reason.
export function formatJson(source: string): { text: string; error?: string } {
  const text = source.replace(/^\uFEFF/, "");
  try {
    JSON.parse(text);
    return { text: indent(text) };
  } catch (error) {
    return {
      text,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// Splits text at line ends into blocks of at least `size` characters, except
// the last. Joining the blocks with "\n" gives the text back.
export function lineBlocks(text: string, size: number): string[] {
  const blocks: string[] = [];
  let start = 0;
  for (;;) {
    const end = text.indexOf("\n", start + size);
    if (end < 0) return [...blocks, text.slice(start)];
    blocks.push(text.slice(start, end));
    start = end + 1;
  }
}
