import type { ILink, Terminal } from "@xterm/xterm";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { registerFileLinks } from "./terminal_file_links";
import {
  cellBesideLink,
  createLinkMouseFilter,
  describeLink,
  fileLink,
  linkHref,
  type LinkAnchor,
  type LinkHover,
  type TerminalLink,
} from "./terminal_link_hover";

// Moving this far with the button down is a drag, as in terminal_mouse.ts.
const DRAG_DISTANCE = 5;

function openLink(link: TerminalLink) {
  const href = linkHref(link);
  if (href) window.open(href, "_blank", "noopener,noreferrer");
}

// Links web addresses, hyperlinks whose text isn't their address, and Markdown
// and JSON files; a click opens them in a new tab. Call it once the terminal is
// open, and pass what the terminal sends to the program through `programInput`.
export function registerTerminalLinks(terminal: Terminal, hover: LinkHover) {
  const element = terminal.element!;
  const mouse = createLinkMouseFilter();
  let pointer: MouseEvent | undefined;
  let press: MouseEvent | undefined;
  let dragged = false;
  const track = (event: MouseEvent) => {
    pointer = event;
    if (event.type === "mousedown") {
      press = event;
      dragged = false;
    } else if (event.buttons && press) {
      dragged ||=
        Math.hypot(
          event.clientX - press.clientX,
          event.clientY - press.clientY,
        ) >= DRAG_DISTANCE;
    }
  };
  element.addEventListener("mousedown", track, true);
  element.addEventListener("mousemove", track, true);
  const anchorAt = ({ clientX, clientY }: MouseEvent): LinkAnchor => {
    const screen = element
      .querySelector(".xterm-screen")!
      .getBoundingClientRect();
    const height = screen.height / terminal.rows;
    const row = Math.floor((clientY - screen.top) / height);
    const top = screen.top + row * height;
    return { x: clientX, top, bottom: top + height };
  };
  const callbacks = (describe: (text: string) => TerminalLink) => ({
    // xterm calls this for every button, and after a drag within the link.
    activate(event: MouseEvent, text: string) {
      if (
        event.button === 0 &&
        event.detail < 2 &&
        !event.shiftKey &&
        !event.altKey &&
        !dragged
      )
        openLink(describe(text));
    },
    hover(event: MouseEvent, text: string, range: ILink["range"]) {
      const link = describe(text);
      mouse.enter(
        cellBesideLink(range, terminal.cols, terminal.buffer.active.viewportY),
        link.action !== undefined,
      );
      // A drag across a link is selecting text.
      if (event.buttons) return;
      hover.enter(link, () => anchorAt(pointer ?? event));
    },
    leave() {
      mouse.leave();
      hover.leave();
    },
  });
  const address = callbacks(describeLink);
  terminal.options.linkHandler = { ...address, allowNonHttpProtocols: true };
  terminal.loadAddon(new WebLinksAddon(address.activate, address));
  registerFileLinks(terminal, callbacks(fileLink));
  return { programInput: mouse.filter };
}
