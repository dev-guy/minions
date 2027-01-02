import React, { useEffect, useRef, type RefObject } from "react";
import type { Channel } from "phoenix";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { applyTerminalFont, fallbackFontFamily } from "./terminal_webgl";
import { registerTerminalLinks } from "./terminal_links";
import type { LinkHover } from "./terminal_link_hover";
import { handleTerminalKey } from "./terminal_keyboard";
import { type TerminalPreferences } from "./terminal_settings";

// This renderer never sends input or resize events to the shared tmux pane.
export function ViewOnlyTerminal({
  id,
  channel,
  preferences,
  scrollback,
  terminalRef,
  refreshRef,
  linkHover,
  onSelection,
  onScrolled,
  onCopy,
  onError,
}: {
  id: string;
  channel: Channel;
  preferences: TerminalPreferences;
  scrollback: number;
  terminalRef: RefObject<Terminal | null>;
  refreshRef: RefObject<((force?: boolean) => void) | null>;
  linkHover: LinkHover;
  onSelection: (selected: boolean) => void;
  onScrolled: (scrolled: boolean) => void;
  onCopy: (text: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const copyRef = useRef(onCopy);
  copyRef.current = onCopy;
  useEffect(() => {
    let disposed = false;
    let pending = false;
    let forceRefresh = false;
    let previous = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const terminal = new Terminal({
      // Needed for terminal.unicode below.
      allowProposedApi: true,
      disableStdin: true,
      convertEol: true,
      cursorBlink: false,
      fontFamily: fallbackFontFamily,
      scrollbar: { showScrollbar: true, width: 14 },
      theme: {
        background: "#111827",
        foreground: "#e5e7eb",
        // Match tmux's copy-mode mode-style (Runtime.attach_argv) so tmux and
        // xterm selections look the same.
        selectionBackground: "#264f78",
        selectionForeground: "#e5e7eb",
        selectionInactiveBackground: "#264f78",
        scrollbarSliderBackground: "#64748b80",
        scrollbarSliderHoverBackground: "#94a3b8b3",
        scrollbarSliderActiveBackground: "#cbd5e1cc",
      },
    });
    terminalRef.current = terminal;
    terminal.open(container.current!);
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    fitRef.current = fit;
    registerTerminalLinks(terminal, linkHover);
    // tmux counts emoji such as ❌ as two columns; xterm's default Unicode 6
    // widths count one, so later cells land a column off and leave residue.
    terminal.loadAddon(new Unicode11Addon());
    terminal.unicode.activeVersion = "11";
    const element = container.current!;
    // A hidden panel has no size; fit would shrink the terminal to 2x1.
    const resize = new ResizeObserver(() => {
      if (element.clientWidth && element.clientHeight) fit.fit();
    });
    resize.observe(element);
    const selection = terminal.onSelectionChange(() =>
      onSelection(terminal.hasSelection()),
    );
    terminal.attachCustomKeyEventHandler((event) =>
      handleTerminalKey(event, terminal, (text) => copyRef.current(text)),
    );
    const following = () =>
      !terminal.hasSelection() &&
      terminal.buffer.active.viewportY === terminal.buffer.active.baseY;
    const refresh = (force = false) => {
      forceRefresh ||= force;
      if (force) {
        terminal.clearSelection();
        terminal.scrollToBottom();
      }
      if (pending || (!forceRefresh && !following())) return;
      pending = true;
      const jump = forceRefresh;
      forceRefresh = false;
      channel
        .push("history", { ansi: true })
        .receive("ok", (reply: { output: string }) => {
          pending = false;
          if (disposed) return;
          // A reader may have scrolled or selected text while the request ran.
          if ((jump || following()) && reply.output !== previous) {
            const append =
              previous.length > 0 && reply.output.startsWith(previous);
            // An inline agent redraws its live area, so most snapshots rewrite the
            // whole history. RIS then synchronized output paints that as one frame
            // instead of a blank terminal followed by the refill.
            terminal.write(
              append
                ? reply.output.slice(previous.length)
                : `\x1bc\x1b[?2026h${reply.output}\x1b[?2026l`,
              () => {
                if (!disposed) terminal.scrollToBottom();
              },
            );
            previous = reply.output;
          }
          if (forceRefresh) refresh(true);
        })
        .receive("error", (reply: { message: string }) => {
          pending = false;
          if (!disposed) onError(reply.message);
        })
        .receive("timeout", () => {
          pending = false;
        });
    };
    refreshRef.current = (force = false) => {
      if (force) refresh(true);
      else if (!timer)
        timer = setTimeout(() => {
          timer = undefined;
          refresh();
        }, 500);
    };
    const atBottom = () =>
      terminal.buffer.active.viewportY >= terminal.buffer.active.baseY;
    const scroll = terminal.onScroll(() => {
      onScrolled(!atBottom());
      if (following()) refreshRef.current?.();
    });
    // Also follow native viewport scrolling from the wheel and scrollbar.
    const viewport = container.current!.querySelector(".xterm-viewport");
    const userScroll = () => onScrolled(!atBottom());
    viewport?.addEventListener("scroll", userScroll, { passive: true });
    refresh(true);
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      refreshRef.current = null;
      terminalRef.current = null;
      fitRef.current = null;
      resize.disconnect();
      linkHover.leave();
      selection.dispose();
      scroll.dispose();
      viewport?.removeEventListener("scroll", userScroll);
      onScrolled(false);
      terminal.dispose();
    };
  }, [
    channel,
    terminalRef,
    refreshRef,
    linkHover,
    onSelection,
    onScrolled,
    onError,
  ]);
  useEffect(() => {
    const terminal = terminalRef.current;
    if (terminal) terminal.options.scrollback = scrollback;
  }, [channel, scrollback, terminalRef]);
  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    return applyTerminalFont(terminal, preferences, () => {
      // A hidden panel has no size; fit would shrink the terminal to 2x1.
      if (container.current?.clientWidth && container.current.clientHeight)
        fitRef.current?.fit();
    });
  }, [channel, preferences.font_family, preferences.font_size, terminalRef]);
  return (
    <div
      ref={container}
      className="agent-terminal"
      id={id}
      aria-label="Independent terminal history"
    />
  );
}
