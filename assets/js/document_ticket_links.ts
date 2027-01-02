import type { Delta, Op } from "quill";
import {
  scopedTicketUrl,
  type TicketSystem,
  ticketReference,
  webUrl,
} from "./ticket_reference.ts";
import { pathBoundary, viewablePath } from "./viewable_path.ts";

// Leave sentence punctuation outside a URL. Match URLs before IDs so an ID
// inside a path, query or fragment can never become a separate Linear link.
const URL_PATTERN = /\b(?:https?|file):\/\/[^\s<>"]*[^\s<>"'.,;:!?)\]}]/;
// Likewise a file's path, before any ID inside it.
const PATH_PATTERN = `${pathBoundary}${viewablePath}`;
const PASTED_PATTERN = new RegExp(
  `(${URL_PATTERN.source})|${PATH_PATTERN}`,
  "gi",
);
const TICKET = /\b[A-Z]{2,}-\d+\b/;
const SCOPED = /\b[a-z0-9-]+\/(?:[\w.-]+#[1-9]\d*|[A-Z][A-Z0-9_]*-\d+)\b/;
const LINK_PATTERN = new RegExp(
  `(${URL_PATTERN.source})|(${PATH_PATTERN})|(${SCOPED.source})|${TICKET.source}`,
  "gi",
);

// Run after Quill's conversion so HTML anchors keep their label and target.
export function linkPastedUrls(ops: Op[]): Op[] {
  return ops.flatMap((op) => {
    const { insert, attributes } = op;
    if (
      typeof insert !== "string" ||
      attributes?.link ||
      attributes?.code ||
      attributes?.["code-block"]
    )
      return [op];

    const linked: Op[] = [];
    let last = 0;
    for (const match of insert.matchAll(PASTED_PATTERN)) {
      const [label, url] = match;
      const href = url ?? pathUrl(label);
      if (!linkableUrl(href)) continue;
      if (match.index > last)
        linked.push({ ...op, insert: insert.slice(last, match.index) });
      linked.push({
        insert: ticketReference(href)?.label ?? label,
        attributes: { ...attributes, link: href },
      });
      last = match.index + label.length;
    }
    if (!last) return [op];
    if (last < insert.length)
      linked.push({ ...op, insert: insert.slice(last) });
    return linked;
  });
}

// A local file, written as file:/// and an absolute path. Browsers may refuse
// to open it from a web page, but the link keeps the path one click away.
function fileUrl(href: string) {
  return /^file:\/\/\/[^/]/i.test(href) && !/[\\\s\p{Cc}]/u.test(href);
}

const linkableUrl = (href: string) => webUrl(href) !== null || fileUrl(href);

// The file:/// address of an absolute path. Its # ? and % are part of the name.
const pathUrl = (path: string) =>
  `file://${path.split("/").map(encodeURIComponent).join("/")}`;

type LinkRange = { start: number; end: number; href: unknown };

// Quill can split one anchor across several formatting runs. Inspect the
// complete label before deciding whether a short Linear link was edited.
function protectedRanges(ops: Op[]) {
  const ranges: LinkRange[] = [];
  let start = 0;
  for (const { insert, attributes } of ops) {
    const end = start + (typeof insert === "string" ? insert.length : 1);
    const href = attributes?.link;
    if (href || attributes?.code || attributes?.["code-block"]) {
      const previous = ranges.at(-1);
      if (previous && previous.end === start && previous.href === href)
        previous.end = end;
      else ranges.push({ start, end, href });
    }
    start = end;
  }
  return ranges;
}

function shortLinearLink(href: unknown, prefix: string | null) {
  return (
    prefix &&
    typeof href === "string" &&
    href.startsWith(prefix) &&
    /^[A-Z]{2,}-\d+$/.test(href.slice(prefix.length))
  );
}

// Produce one formatting delta. On initial load, link only bare IDs and the
// paths of Markdown and JSON files. After an edit or blur, also link typed URLs
// without shortening their text.
export function documentLinkChanges(
  contents: Delta,
  prefix: string | null,
  caret?: number | null,
  systems: TicketSystem[] = [],
): Op[] {
  const changes: Op[] = [];
  let position = 0;
  let offset = 0;

  contents.eachLine((line, attributes) => {
    const base = offset;
    offset += line.length() + 1;
    // Quill stores block formatting on the terminating newline.
    if (attributes["code-block"]) return;

    // Each embed occupies one position, unlike in Quill's getText().
    const text = line.ops
      .map((op) => (typeof op.insert === "string" ? op.insert : " "))
      .join("");
    const touches = (start: number, end: number) =>
      caret != null && caret >= base + start && caret <= base + end;
    const format = (start: number, end: number, link: string | null) => {
      if (base + start > position)
        changes.push({ retain: base + start - position });
      changes.push({ retain: end - start, attributes: { link } });
      position = base + end;
    };

    const ranges = protectedRanges(line.ops);
    let next = 0;
    // Clean up digits left behind when the user deletes the ticket key.
    function advance(until: number) {
      while (ranges[next]?.end <= until) {
        const { start, end, href } = ranges[next++];
        if (
          shortLinearLink(href, prefix) &&
          /^[\s\d-]+$/.test(text.slice(start, end)) &&
          !touches(start, end)
        )
          format(start, end, null);
      }
    }

    for (const match of text.matchAll(LINK_PATTERN)) {
      const [label, url, path, scoped] = match;
      const start = match.index;
      const end = start + label.length;
      if (touches(start, end)) continue;
      advance(start);
      const range = ranges[next];
      if (range && range.start < end) {
        // Retarget only an edited ID occupying a whole short Linear link.
        if (
          url ||
          path ||
          scoped ||
          range.start !== start ||
          range.end !== end ||
          !shortLinearLink(range.href, prefix) ||
          range.href === prefix + label
        )
          continue;
      }
      if (url) {
        if (caret !== undefined && linkableUrl(url)) format(start, end, url);
      } else if (path) {
        const href = pathUrl(path);
        if (linkableUrl(href)) format(start, end, href);
      } else if (scoped) {
        const href = scopedTicketUrl(systems, label);
        if (href) format(start, end, href);
      } else if (prefix && TICKET.test(label)) {
        format(start, end, prefix + label);
      }
    }
    advance(text.length);
  });
  return changes;
}
