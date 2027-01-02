import type { IBuffer, IDisposable, ILink, Terminal } from "@xterm/xterm";
import { pathBoundary, pathCharacter, viewablePath } from "./viewable_path.ts";

export type FileLink = { path: string; range: ILink["range"] };

// How many rows above and below the pointer a wrapped path may span.
const maxRows = 10;
// Agents wrap a little short of the right edge.
const edgeColumns = 6;

const fileLink = new RegExp(`${pathBoundary}(?:file://)?${viewablePath}`, "gi");
const unfinishedPath = new RegExp(
  `${pathBoundary}(?:file://)?/${pathCharacter}*$`,
);
const startsWithPath = new RegExp(`^${pathCharacter}`);

// One entry per UTF-16 unit, so regular expression offsets map to cells.
type Unit = { text: string; x: number; endX: number; y: number };

function rowUnits(buffer: IBuffer, row: number): Unit[] {
  const line = buffer.getLine(row);
  const units: Unit[] = [];
  for (let column = 0; line && column < line.length; column++) {
    const cell = line.getCell(column);
    // The second half of a wide character has no width of its own.
    if (!cell || cell.getWidth() === 0) continue;
    for (const text of (cell.getChars() || " ").split(""))
      units.push({
        text,
        x: column + 1,
        endX: column + cell.getWidth(),
        y: row + 1,
      });
  }
  return units;
}

const textOf = (units: Unit[]) => units.map((unit) => unit.text).join("");

// Joins a row to the text above when the terminal wrapped it, or when a program
// broke a path at the right edge and indented the rest. Null if neither.
function joinRow(
  above: Unit[],
  row: Unit[],
  wrapped: boolean,
  columns: number,
) {
  if (wrapped) return [...above, ...row];
  const head = above.slice(0, textOf(above).trimEnd().length);
  const text = textOf(head);
  const tail = row.slice(row.findIndex((unit) => unit.text.trim()));
  const atEdge = (head.at(-1)?.endX ?? 0) > columns - edgeColumns;
  if (
    !atEdge ||
    !unfinishedPath.test(text) ||
    /\.(?:md|json)$/i.test(text) ||
    !startsWithPath.test(textOf(tail))
  )
    return null;
  return [...head, ...tail];
}

function filePath(text: string) {
  if (!/^file:/i.test(text)) return text;
  try {
    return decodeURIComponent(new URL(text).pathname);
  } catch {
    return null;
  }
}

// The absolute paths to Markdown and JSON files that touch a row (counted from 1).
export function findFileLinks(
  buffer: IBuffer,
  row: number,
  columns: number,
): FileLink[] {
  const first = Math.max(0, row - 1 - maxRows);
  const last = Math.min(buffer.length - 1, row - 1 + maxRows);
  const groups: Unit[][] = [];
  for (let index = first; index <= last; index++) {
    const units = rowUnits(buffer, index);
    const above = groups.at(-1);
    const wrapped = buffer.getLine(index)?.isWrapped ?? false;
    const joined = above && joinRow(above, units, wrapped, columns);
    if (joined) groups[groups.length - 1] = joined;
    else groups.push(units);
  }
  return groups.flatMap((units) =>
    [...textOf(units).matchAll(fileLink)].flatMap((match) => {
      const start = units[match.index]!;
      const end = units[match.index + match[0].length - 1]!;
      const path = filePath(match[0]);
      if (!path || start.y > row || end.y < row) return [];
      return [
        {
          path,
          range: {
            start: { x: start.x, y: start.y },
            end: { x: end.endX, y: end.y },
          },
        },
      ];
    }),
  );
}

// Links the Markdown and JSON files in the terminal's text.
export function registerFileLinks(
  terminal: Terminal,
  callbacks: {
    activate: (event: MouseEvent, path: string) => void;
    hover?: (event: MouseEvent, path: string, range: ILink["range"]) => void;
    leave?: () => void;
  },
): IDisposable {
  return terminal.registerLinkProvider({
    provideLinks(row, callback) {
      const links = findFileLinks(terminal.buffer.active, row, terminal.cols);
      callback(
        links.map(({ path, range }) => ({
          text: path,
          range,
          hover: (event) => callbacks.hover?.(event, path, range),
          leave: () => callbacks.leave?.(),
          activate: (event) => callbacks.activate(event, path),
        })),
      );
    },
  });
}
