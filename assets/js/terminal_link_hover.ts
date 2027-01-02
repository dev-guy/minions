import { localFileFromUrl, localFilePath } from "./routes.ts";

// `text` is the address or path to show and copy. `action` says what a click
// does; files the app can't show and unusual protocols have none.
export type TerminalLink = {
  kind: "url" | "file";
  text: string;
  action?: string;
};
// The pointer's position and its row's edges, in window coordinates.
export type LinkAnchor = { x: number; top: number; bottom: number };
export type LinkHover = ReturnType<typeof createLinkHover>;

const SHOW_DELAY_MS = 300;
// Time to move the pointer from the link onto its card.
const LEAVE_GRACE_MS = 300;

// Decides when a hovered link's card shows and hides.
export function createLinkHover(
  show: (link: TerminalLink, anchor: LinkAnchor) => void,
  hide: () => void,
) {
  let current: TerminalLink | null = null;
  let shown = false;
  // The pointer is on the card.
  let held = false;
  let showTimer: ReturnType<typeof setTimeout> | undefined;
  let leaveTimer: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    clearTimeout(showTimer);
    held = false;
    if (!shown) return;
    shown = false;
    hide();
  };
  const leave = () => {
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(
      () => {
        // Browsers may report entering the card before leaving the link.
        if (held) return;
        current = null;
        close();
      },
      shown ? LEAVE_GRACE_MS : 0,
    );
  };
  return {
    // The anchor is read when the card shows, by when the pointer may have moved.
    enter(link: TerminalLink, anchor: () => LinkAnchor) {
      clearTimeout(leaveTimer);
      // A redraw under a still pointer leaves the link and enters it again.
      if (current?.kind === link.kind && current.text === link.text) return;
      close();
      current = link;
      showTimer = setTimeout(() => {
        shown = true;
        show(link, anchor());
      }, SHOW_DELAY_MS);
    },
    leave,
    hold() {
      held = true;
    },
    release() {
      held = false;
      leave();
    },
    // Hides the card until the pointer leaves the link and comes back.
    dismiss() {
      if (held) current = null;
      close();
    },
  };
}

export const fileLink = (path: string): TerminalLink => ({
  kind: "file",
  text: path,
  action: "Click to open in the file viewer",
});

// Programs choose a hyperlink's address, so only web pages and files the app
// shows get an action.
export function describeLink(address: string): TerminalLink {
  const viewable = localFileFromUrl(address);
  if (viewable) return fileLink(viewable);
  try {
    const url = new URL(address);
    if (url.protocol === "file:")
      return { kind: "file", text: decodeURIComponent(url.pathname) };
    if (/^https?:$/.test(url.protocol))
      return { kind: "url", text: address, action: "Click to open" };
  } catch {
    // Not an address; show it as it is.
  }
  return { kind: "url", text: address };
}

// Where a click goes; null when the link has no action.
export const linkHref = ({ kind, text, action }: TerminalLink) =>
  action ? (kind === "file" ? localFilePath(text) : text) : null;

type Cell = { x: number; y: number };

// A cell next to a link, in screen coordinates. The last column may hold tmux's
// scrollbar. Null when the link fills its rows.
export function cellBesideLink(
  { start, end }: { start: Cell; end: Cell },
  columns: number,
  scrolledRows: number,
): Cell | null {
  if (end.x + 1 < columns) return { x: end.x + 1, y: end.y - scrolledRows };
  if (start.x > 1) return { x: start.x - 1, y: start.y - scrolledRows };
  return null;
}

// Mouse movement with no button held: 35, plus 4, 8 and 16 for held keys.
const movement = /^\x1b\[<(?:35|39|43|47|51|55|59|63);\d+;\d+M$/;
// The left button, alone or with Ctrl.
const press = /^\x1b\[<(?:0|16);\d+;\d+M$/;
const release = /^\x1b\[<(?:0|16);\d+;\d+m$/;

// Keeps programs that track the mouse from acting on links as well. Fullscreen
// Claude Code draws its own tooltip on a link under the pointer, so it hears
// that the pointer is beside the link instead. It doesn't hear a click that
// opens a link here, only a drag that starts on one.
export function createLinkMouseFilter() {
  let onLink = false;
  let opens = false;
  let beside: Cell | null = null;
  let reported = false;
  let heldPress = "";
  return {
    enter(cell: Cell | null, clickOpens: boolean) {
      onLink = true;
      opens = clickOpens;
      beside = cell;
      reported = false;
    },
    leave() {
      onLink = false;
    },
    filter(input: string) {
      if (heldPress) {
        const pressed = heldPress;
        heldPress = "";
        return onLink && release.test(input) ? "" : pressed + input;
      }
      if (!onLink) return input;
      if (opens && press.test(input)) {
        heldPress = input;
        return "";
      }
      if (!movement.test(input)) return input;
      if (reported || !beside) return "";
      reported = true;
      return `\x1b[<35;${beside.x};${beside.y}M`;
    },
  };
}

const EDGE_GAP = 8;
const POINTER_INSET = 24;

// Places the card against the pointer's row, so the pointer can cross onto it:
// above, or below when the terminal has no room above.
export function linkCardPosition(
  anchor: LinkAnchor,
  frame: { left: number; top: number; width: number },
  card: { width: number; height: number },
) {
  const above = anchor.top - frame.top - card.height;
  return {
    left: Math.max(
      EDGE_GAP,
      Math.min(
        anchor.x - frame.left - POINTER_INSET,
        frame.width - card.width - EDGE_GAP,
      ),
    ),
    top: above >= 0 ? above : anchor.bottom - frame.top,
  };
}
