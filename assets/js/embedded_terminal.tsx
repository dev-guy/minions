import { consumeResumedTerminal } from "./workflow_motion";
import { ExitedSessionBar } from "./exited_session_bar";
import { TerminalFullscreenButton } from "./terminal_fullscreen_button";
import { recordTerminalVisit, type TerminalVisit } from "./terminal_history";
import { workspaceSessionsKey } from "./workspace_sessions";
import React, { useEffect, useRef, useState } from "react";
import { Socket, type Channel } from "phoenix";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { applyTerminalFont, fallbackFontFamily } from "./terminal_webgl";
import {
  handleTerminalKey,
  isCopyShortcut,
  pastesImageOnly,
  returnsToLive,
} from "./terminal_keyboard";
import { attachTerminalDragSelection } from "./terminal_mouse";
import { registerTerminalLinks } from "./terminal_links";
import { useTerminalLinkCard } from "./terminal_link_card";
import { chunkTerminalInput } from "./terminal_input";
import {
  dragHasPaths,
  droppedPaths,
  pastedPaths,
  uploadDroppedFile,
} from "./terminal_drop";
import { ViewOnlyTerminal } from "./view_only_terminal";
import { useQueryClient } from "@tanstack/react-query";
import { rpc, headers, unwrap } from "./api";
import { jumpButtonPositions } from "./jump_button";
import {
  defaultTerminalPreferences,
  maxSavedFontSize,
  minSavedFontSize,
  saveTerminalSettings,
  terminalFontFamilies,
  terminalFontFamily,
  terminalFontFamilyLabel,
  type TerminalPreferences,
  useTerminalSettings,
} from "./terminal_settings";
import { defaultHistoryLimit, useTmuxSettings } from "./tmux_settings";

const minFontSize = 8;
const maxFontSize = 40;

function TerminalToolbarIcon({
  name,
  busy = false,
}: {
  name:
    | "bottom"
    | "copy"
    | "check"
    | "select"
    | "text"
    | "control"
    | "clear"
    | "refresh"
    | "fontDown"
    | "fontUp"
    | "fontSave";
  busy?: boolean;
}) {
  const paths = {
    bottom: "M12 5v14m-6-6 6 6 6-6",
    copy: "M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2",
    check: "M20 6 9 17l-5-5",
    select: "M8 3h8M12 3v18M8 21h8M4 8v8m16-8v8",
    text: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 13h8m-8 4h8",
    control:
      "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2 4h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8",
    clear: "M3 6h18M3 12h9M3 18h6m6-5 6 6m0-6-6 6",
    refresh: "M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6",
    // A small A for smaller text, a large A for larger text.
    fontDown: "M2.5 20 7.5 7 12.5 20M4.4 15h6.2M15.5 13.5h6",
    fontUp: "M1 21 7 3 13 21M3.3 14h7.4M16 12h6M19 9v6",
    fontSave:
      "M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 0v5h8V3M7 21v-7h10v7",
  };
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={busy ? "animate-spin" : undefined}
    >
      <path d={paths[busy ? "refresh" : name]} />
    </svg>
  );
}

// Tells the server which connections are this page's, so reopening a session takes
// control back from this page's own connection when that one is still closing.
const pageId = crypto.randomUUID();

type FontOverride = { size?: number; family?: string };
// Each terminal's temporary font, by session, for as long as the page is open.
const fontOverrides = new Map<string, FontOverride>();

export function EmbeddedTerminal({
  sessionId,
  shell = false,
  onClosed,
  onEnded,
  historyContext,
  fullScreen = false,
  onToggleFullScreen,
  sessionTabs,
  label,
  agentName = "The agent",
}: {
  sessionTabs?: React.ReactNode;
  // The terminal's accessible name, such as "Claude terminal".
  label?: string;
  // The harness's name, such as "Claude", for an agent terminal.
  agentName?: string;
  fullScreen?: boolean;
  onToggleFullScreen?: () => void;
  historyContext?: Omit<TerminalVisit, "sessionId" | "kind" | "visitedAt">;
  sessionId: string;
  shell?: boolean;
  onClosed?: () => void;
  onEnded?: () => void;
}) {
  const historyContextRef = useRef(historyContext);
  historyContextRef.current = historyContext;
  useEffect(() => {
    if (historyContextRef.current)
      recordTerminalVisit({
        ...historyContextRef.current,
        sessionId,
        kind: shell ? "shell" : "agent",
      });
  }, [sessionId, shell]);
  const cache = useQueryClient();
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;
  const container = useRef<HTMLDivElement>(null);
  const channelRef = useRef<Channel | null>(null);
  // Set from each join: whether this session's tmux client attached with appesc.
  const applicationEscapeRef = useRef(false);
  const terminalRef = useRef<Terminal | null>(null);
  const viewOnlyTerminalRef = useRef<Terminal | null>(null);
  const refreshHistoryRef = useRef<((force?: boolean) => void) | null>(null);
  const historySelectionRef = useRef("");
  // tmux reports a mouse selection a round trip after the click, so a quick
  // Cmd-C waits for it instead of finding nothing selected.
  const pendingSelectionRef = useRef<{
    until: number;
    waiters: (() => void)[];
  }>({ until: 0, waiters: [] });
  const settlePendingSelection = () => {
    const pending = pendingSelectionRef.current;
    pending.until = 0;
    pending.waiters.splice(0).forEach((wake) => wake());
  };
  const awaitPendingSelection = () => {
    const pending = pendingSelectionRef.current;
    const remaining = pending.until - Date.now();
    if (remaining <= 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = window.setTimeout(settlePendingSelection, remaining);
      pending.waiters.push(() => {
        window.clearTimeout(timer);
        resolve();
      });
    });
  };
  const appScreenRef = useRef(false);
  const resizeRef = useRef<(() => void) | null>(null);
  const savedPreferences =
    useTerminalSettings().data || defaultTerminalPreferences;
  // Temporary font for this terminal only, until saved; unset follows the
  // settings. Absolute, so saving another terminal's font leaves this one as is.
  // Kept per session in memory, because switching tabs reuses this component.
  const [, setFontOverridesVersion] = useState(0);
  const sessionFontOverride = fontOverrides.get(sessionId);
  const fontOverride = sessionFontOverride?.size ?? null;
  const familyOverride = sessionFontOverride?.family ?? null;
  const updateFontOverride = (id: string, override: FontOverride | null) => {
    if (override) fontOverrides.set(id, override);
    else fontOverrides.delete(id);
    setFontOverridesVersion((version) => version + 1);
  };
  const setFontOverride = (size: number) =>
    updateFontOverride(sessionId, { ...sessionFontOverride, size });
  const setFamilyOverride = (family: string) =>
    updateFontOverride(sessionId, { ...sessionFontOverride, family });
  const [savingFont, setSavingFont] = useState(false);
  const fontFamily = familyOverride ?? savedPreferences.font_family;
  const fontSize = Math.min(
    maxFontSize,
    Math.max(minFontSize, fontOverride ?? savedPreferences.font_size),
  );
  const fontSizeSavable =
    fontSize >= minSavedFontSize && fontSize <= maxSavedFontSize;
  const preferences =
    fontSize === savedPreferences.font_size &&
    fontFamily === savedPreferences.font_family
      ? savedPreferences
      : { ...savedPreferences, font_family: fontFamily, font_size: fontSize };
  const fontChanged =
    fontSize !== savedPreferences.font_size ||
    fontFamily !== savedPreferences.font_family;
  const scrollback =
    useTmuxSettings().data?.history_limit ?? defaultHistoryLimit;
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const textSelectionActive = selectMode || hasSelection;
  const [showText, setShowText] = useState(false);
  const [outputText, setOutputText] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [dropping, setDropping] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | undefined>(undefined);
  const [clearingHistory, setClearingHistory] = useState(false);
  // True while the reader views history above the live screen.
  const [scrolled, setScrolled] = useState(false);
  const scrolledRef = useRef(false);
  scrolledRef.current = scrolled;
  const scrollCheckRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  // tmux owns the controller's history, so ask it after scroll gestures.
  const checkScroll = () => {
    if (scrollCheckRef.current) clearTimeout(scrollCheckRef.current);
    scrollCheckRef.current = setTimeout(() => {
      scrollCheckRef.current = undefined;
      if (viewOnlyTerminalRef.current) return;
      channelRef.current
        ?.push("scroll_state", {})
        .receive("ok", (reply: { scrolled: boolean }) => {
          if (viewOnlyTerminalRef.current) return;
          setScrolled(reply.scrolled);
          // Leaving history drops tmux's selection, so forget the copy of it here.
          if (scrolledRef.current && !reply.scrolled) {
            historySelectionRef.current = "";
            setHasSelection(terminalRef.current?.hasSelection() ?? false);
          }
        });
    }, 150);
  };
  const checkScrollRef = useRef(checkScroll);
  checkScrollRef.current = checkScroll;
  const loadHistory = () => {
    setOutputText(snapshot());
    setShowText(true);
    setCopyStatus("");
    channelRef.current
      ?.push("history", {})
      .receive("ok", (reply: { output: string }) => setOutputText(reply.output))
      .receive("error", (reply: { message: string }) =>
        setCopyStatus(reply.message),
      );
  };
  const exitTextSelection = (returnToLive = false) => {
    if (mine && (returnToLive || historySelectionRef.current))
      channelRef.current?.push("clear_selection", {
        return_to_live: returnToLive,
      });
    historySelectionRef.current = "";
    setHasSelection(false);
    setSelectMode(false);
    if (returnToLive) setShowText(false);
    const field = textRef.current;
    if (field && !returnToLive) {
      const scrollTop = field.scrollTop;
      const scrollLeft = field.scrollLeft;
      field.setSelectionRange(field.selectionEnd, field.selectionEnd);
      field.focus({ preventScroll: true });
      field.scrollTop = scrollTop;
      field.scrollLeft = scrollLeft;
    }
    terminalRef.current?.clearSelection();
    viewOnlyTerminalRef.current?.clearSelection();
    if (!showText || returnToLive)
      (viewOnlyTerminalRef.current || terminalRef.current)?.focus();
  };

  const snapshot = () => {
    const buffer = (viewOnlyTerminalRef.current || terminalRef.current)?.buffer
      .active;
    if (!buffer) return "";
    let text = "";
    for (let row = 0; row < buffer.length; row++) {
      const line = buffer.getLine(row);
      if (line)
        text +=
          (row > 0 && !line.isWrapped ? "\n" : "") +
          line.translateToString(true);
    }
    return text.trimEnd();
  };
  const copyText = async (text: string) => {
    if (!text) {
      setCopyStatus("No output to copy yet.");
      return;
    }
    // Leave tmux history before the clipboard write settles, so a paste right
    // after copying reaches the program instead of tmux copy mode.
    if (!showText) jumpToBottomRef.current();
    try {
      await navigator.clipboard.writeText(text);
      if (showText) exitTextSelection();
      setCopyStatus("Copied");
      setCopied(true);
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopyStatus("Open Text view to select and copy with your browser.");
    }
  };
  const copyTextRef = useRef(copyText);
  copyTextRef.current = copyText;
  const jumpToBottom = () => {
    exitTextSelection(true);
    (viewOnlyTerminalRef.current || terminalRef.current)?.scrollToBottom();
    refreshHistoryRef.current?.(true);
    setScrolled(false);
  };
  const jumpToBottomAndFocus = () => {
    jumpToBottom();
    (viewOnlyTerminalRef.current || terminalRef.current)?.focus();
  };
  const jumpToBottomRef = useRef(jumpToBottom);
  jumpToBottomRef.current = jumpToBottom;
  const copyOutput = () => {
    const field = textRef.current;
    const selected =
      field && field.selectionEnd > field.selectionStart
        ? field.value.slice(field.selectionStart, field.selectionEnd)
        : "";
    void copyText(
      selected ||
        viewOnlyTerminalRef.current?.getSelection() ||
        historySelectionRef.current ||
        terminalRef.current?.getSelection() ||
        (showText ? outputText : snapshot()),
    );
  };
  const [resumed, setResumed] = useState<string>();
  const [connection, setConnection] = useState("Connecting…");
  const [mine, setMine] = useState(false);
  const [error, setError] = useState("");
  const [ended, setEnded] = useState(false);
  // An agent's exit status while its dead pane waits to be resumed or closed.
  const [exited, setExited] = useState<number | null>(null);
  const { hover: linkHover, element: linkCard } = useTerminalLinkCard();
  useEffect(() => {
    setConnection("Connecting…");
    setMine(false);
    setEnded(false);
    setExited(null);
    setError("");
    setHasSelection(false);
    setScrolled(false);
    historySelectionRef.current = "";
    let disposed = false;
    let socket: Socket | undefined;
    let preparing = false;
    let controller = false;
    let dead = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const terminal = new Terminal({
      // Needed for terminal.unicode below.
      allowProposedApi: true,
      cursorBlink: defaultTerminalPreferences.cursor_blink,
      cursorStyle: defaultTerminalPreferences.cursor_style,
      cursorInactiveStyle: defaultTerminalPreferences.cursor_style,
      disableStdin: true,
      fontFamily: fallbackFontFamily,
      fontSize: defaultTerminalPreferences.font_size,
      scrollback: defaultHistoryLimit,
      // tmux owns the history and renders its draggable scrollbar.
      scrollbar: { showScrollbar: false },
      macOptionClickForcesSelection: true,
      rightClickSelectsWord: true,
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
    const clipboardSelection = terminal.parser.registerOscHandler(
      52,
      (data) => {
        if (!controller) return true;
        const separator = data.indexOf(";");
        if (separator < 0) return true;
        try {
          const bytes = Uint8Array.from(
            atob(data.slice(separator + 1)),
            (char) => char.charCodeAt(0),
          );
          historySelectionRef.current = new TextDecoder().decode(bytes);
          setHasSelection(Boolean(historySelectionRef.current));
          setCopyStatus("");
          settlePendingSelection();
        } catch {
          // Ignore unsupported clipboard queries or malformed selection data.
        }
        return true;
      },
    );
    const bufferChange = terminal.buffer.onBufferChange(() => {
      resizeRef.current?.();
    });
    const selection = terminal.onSelectionChange(() => {
      if (viewOnlyTerminalRef.current) return;
      setHasSelection(
        terminal.hasSelection() || Boolean(historySelectionRef.current),
      );
      setCopyStatus("");
    });
    terminal.attachCustomKeyEventHandler((event) => {
      // tmux takes Esc and Enter while scrolled up: they answer its prompts, such
      // as search or go to line, and otherwise leave history (Runtime.attach_argv).
      // With input off, e.g. once the agent exits, only the app can leave history.
      if (
        terminal.options.disableStdin &&
        scrolledRef.current &&
        !event.isComposing &&
        returnsToLive(event)
      ) {
        if (event.type === "keydown") {
          event.preventDefault();
          jumpToBottomRef.current();
        }
        return false;
      }
      if (event.type === "keydown") checkScrollRef.current();
      if (
        isCopyShortcut(event) &&
        pendingSelectionRef.current.until > Date.now() &&
        !terminal.hasSelection() &&
        !historySelectionRef.current
      ) {
        if (event.type === "keydown") {
          event.preventDefault();
          void awaitPendingSelection().then(() => {
            const text = terminal.getSelection() || historySelectionRef.current;
            if (text) void copyTextRef.current(text);
          });
        }
        return false;
      }
      return handleTerminalKey(
        event,
        {
          input: (data) => terminal.input(data),
          hasSelection: () =>
            terminal.hasSelection() || Boolean(historySelectionRef.current),
          getSelection: () =>
            terminal.getSelection() || historySelectionRef.current,
        },
        (text) => copyTextRef.current(text),
        applicationEscapeRef.current,
      );
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    // tmux counts emoji such as ❌ as two columns; xterm's default Unicode 6
    // widths count one, so later cells land a column off and leave residue.
    terminal.loadAddon(new Unicode11Addon());
    terminal.unicode.activeVersion = "11";
    terminal.open(container.current!);
    const links = registerTerminalLinks(terminal, linkHover);
    const detachDragSelection = attachTerminalDragSelection(
      terminal,
      () => {
        if (historySelectionRef.current)
          channelRef.current?.push("clear_selection", {});
        historySelectionRef.current = "";
        setHasSelection(false);
        // Resolves before the drag threshold in practice; until then tmux selects.
        appScreenRef.current = false;
        channelRef.current
          ?.push("scroll_state", {})
          .receive("ok", (reply: { scrolled: boolean; alternate: boolean }) => {
            appScreenRef.current = reply.alternate && !reply.scrolled;
          });
      },
      () => appScreenRef.current,
      () => terminal.getSelection() || historySelectionRef.current,
      () => {
        pendingSelectionRef.current.until = Date.now() + 1000;
      },
    );
    const element = container.current!;
    const resize = () => {
      // A hidden panel (e.g. while Settings is open, or after releasing
      // control) has no size; fit would shrink the terminal to 2x1.
      if (!element.clientWidth || !element.clientHeight) return;
      const dimensions = fit.proposeDimensions();
      if (!dimensions || isNaN(dimensions.cols) || isNaN(dimensions.rows))
        return;
      if (terminal.buffer.active.type === "alternate") {
        const cellWidth = terminal.dimensions?.css.cell.width;
        if (cellWidth && terminal.element) {
          terminal.resize(
            Math.max(2, Math.floor(terminal.element.clientWidth / cellWidth)),
            dimensions.rows,
          );
        } else {
          terminal.resize(dimensions.cols, dimensions.rows);
        }
      } else {
        terminal.resize(dimensions.cols, dimensions.rows);
      }
      channelRef.current?.push("resize", {
        cols: terminal.cols,
        rows: terminal.rows,
      });
    };
    // Capture: xterm stops wheel and mouse events it reports to tmux.
    const scrollGesture = () => checkScrollRef.current();
    element.addEventListener("wheel", scrollGesture, {
      capture: true,
      passive: true,
    });
    element.addEventListener("mouseup", scrollGesture, true);
    // Capture, so xterm's own paste handler never sends an empty paste.
    const imagePaste = (event: ClipboardEvent) => {
      if (!pastesImageOnly(event.clipboardData)) return;
      event.preventDefault();
      event.stopPropagation();
      terminal.input("\x16");
    };
    element.addEventListener("paste", imagePaste, true);
    // Dropped files paste their paths instead of the browser opening them.
    // The viewport also holds the view-only terminal, which takes no input.
    const viewport = element.parentElement!;
    const dragOver = (event: DragEvent) => {
      if (!event.dataTransfer || !dragHasPaths([...event.dataTransfer.types]))
        return;
      event.preventDefault();
      event.dataTransfer.dropEffect = controller ? "copy" : "none";
      setDropping(controller);
    };
    const dragLeave = (event: DragEvent) => {
      if (!viewport.contains(event.relatedTarget as Node | null))
        setDropping(false);
    };
    const drop = async (event: DragEvent) => {
      const data = event.dataTransfer;
      if (!data || !dragHasPaths([...data.types])) return;
      event.preventDefault();
      setDropping(false);
      if (!controller) {
        setCopyStatus("Take control of the terminal to drop files.");
        return;
      }
      // Read the drag now: its data is gone once this handler yields.
      const paths = droppedPaths(data.getData("text/uri-list"));
      const folders = Array.from(data.items).some(
        (item) => item.webkitGetAsEntry?.()?.isDirectory,
      );
      const files = Array.from(data.files);
      if (paths.length) {
        terminal.paste(pastedPaths(paths));
        terminal.focus();
        return;
      }
      if (folders) {
        setCopyStatus(
          "Browsers hide a dropped folder's path. In Finder, ⌥⌘C copies it.",
        );
        return;
      }
      if (!files.length) return;
      setCopyStatus(files.length === 1 ? "Copying file…" : "Copying files…");
      try {
        const copies = await Promise.all(
          files.map((file) => uploadDroppedFile(file, headers())),
        );
        if (disposed) return;
        terminal.paste(pastedPaths(copies));
        terminal.focus();
        setCopyStatus(
          "Pasted the path of a copy: browsers hide where a dropped file lives.",
        );
      } catch (failure) {
        if (!disposed) {
          setCopyStatus("");
          setError((failure as Error).message);
        }
      }
    };
    const dropListener = (event: DragEvent) => void drop(event);
    viewport.addEventListener("dragover", dragOver);
    viewport.addEventListener("dragleave", dragLeave);
    viewport.addEventListener("drop", dropListener);
    const observer = new ResizeObserver(resize);
    resizeRef.current = resize;
    observer.observe(container.current!);
    const input = terminal.onData((data) => {
      for (const chunk of chunkTerminalInput(links.programInput(data)))
        channelRef.current
          ?.push("input", { data: chunk })
          .receive("ok", () => setError(""))
          .receive("error", (reply) => setError(reply.message));
    });
    const write = (encoded: string) =>
      terminal.write(
        Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)),
      );
    const reconnect = () => {
      if (disposed || retry) return;
      controller = false;
      terminal.options.disableStdin = true;
      setMine(false);
      setConnection("Reconnecting…");
      retry = setTimeout(() => {
        retry = undefined;
        void connect();
      }, 2500);
    };
    async function connect() {
      if (disposed) return;
      const previousSocket = socket;
      socket = undefined;
      previousSocket?.disconnect();
      try {
        const attachment = (await unwrap(
          rpc.agentAction({
            headers: headers(),
            input: {
              operation: shell ? "attach_terminal" : "attach",
              params: { session_id: sessionId },
            },
          }),
        )) as { token: string };
        if (disposed) return;
        socket = new Socket("/agent-socket", {
          params: { token: attachment.token },
          reconnectAfterMs: () => 60_000,
        });
        const transport = socket;
        const reconnectTransport = () => {
          if (socket === transport) reconnect();
        };
        socket.onError(reconnectTransport);
        socket.onClose(reconnectTransport);
        const channel = socket.channel(`agent:${sessionId}`, {
          page: pageId,
        });
        let live = false;
        channelRef.current = channel;
        channel.on("output", (payload) => {
          if (disposed || socket !== transport) return;
          write(payload.data);
          refreshHistoryRef.current?.();
        });
        channel.on("history_cleared", () => {
          terminal.clear();
          terminal.clearSelection();
          historySelectionRef.current = "";
          setHasSelection(false);
          setSelectMode(false);
          setShowText(false);
          setOutputText("");
          setCopyStatus("Scrollback cleared");
          refreshHistoryRef.current?.(true);
        });
        channel.on("automation", (payload) => {
          if (disposed || socket !== transport) return;
          preparing = payload.active && !payload.inputAllowed;
          terminal.options.disableStdin = preparing || dead || !controller;
          setConnection(preparing ? "Preparing action…" : "Connected");
          setError("");
        });
        channel.on("control", (payload) => {
          if (disposed || socket !== transport) return;
          controller = payload.mine;
          historySelectionRef.current = "";
          setHasSelection(false);
          setMine(payload.mine);
          setError("");
          terminal.options.disableStdin = preparing || dead || !payload.mine;
        });
        // A dead pane takes no input until the agent resumes in it.
        channel.on("exited", (payload: { code: number }) => {
          if (disposed || socket !== transport) return;
          dead = true;
          terminal.options.disableStdin = true;
          setExited(payload.code);
          void cache.invalidateQueries({ queryKey: workspaceSessionsKey });
        });
        channel.on("resumed", () => {
          if (disposed || socket !== transport) return;
          dead = false;
          terminal.options.disableStdin = preparing || !controller;
          setExited(null);
          terminal.focus();
        });
        channel.on("ended", (payload) => {
          if (disposed || socket !== transport) return;
          live = false;
          endedRef.current?.();
          setEnded(true);
          setMine(false);
          terminal.options.disableStdin = true;
          setConnection("Terminal ended");
          if (payload.closed) {
            void cache.invalidateQueries({ queryKey: workspaceSessionsKey });
            onClosedRef.current?.();
          }
        });
        channel.onError(reconnectTransport);
        socket.connect();
        channel
          .join()
          .receive("ok", (payload) => {
            if (disposed || socket !== transport) return;
            terminal.reset();
            // Replay is bounded and may omit tmux's initial screen/mouse setup.
            // Establish its alternate screen before replaying existing content.
            terminal.write("\x1b[?1049h");
            write(payload.output);
            terminal.write("\x1b[?1000h\x1b[?1002h\x1b[?1006h");
            live = !payload.ended;
            if (!live) endedRef.current?.();
            setEnded(payload.ended);
            dead = !shell && payload.exited != null;
            setExited(dead ? payload.exited : null);
            applicationEscapeRef.current = payload.applicationEscape === true;
            preparing = payload.automating && !payload.inputAllowed;
            setConnection(
              payload.ended
                ? "Terminal ended"
                : preparing
                  ? "Preparing action…"
                  : "Connected",
            );
            if (!shell && !payload.ended && consumeResumedTerminal(sessionId)) {
              setResumed(sessionId);
            }
            setError("");
            resize();
            if (!payload.ended && !payload.controlled) {
              channel
                .push("control", {})
                // A session left scrolled up in tmux history opens at the live
                // screen. Only the controller may leave tmux history.
                .receive("ok", () =>
                  channel
                    .push("scroll_state", {})
                    .receive("ok", (reply: { scrolled: boolean }) => {
                      if (!reply.scrolled) return;
                      channel.push("clear_selection", { return_to_live: true });
                      setScrolled(false);
                    }),
                )
                .receive("error", (reply) => setError(reply.message));
            }
          })
          .receive("error", (payload) => {
            setError(payload.message);
            reconnect();
          });
      } catch (e) {
        if (!disposed) {
          setError((e as Error).message);
          reconnect();
        }
      }
    }
    void connect();
    return () => {
      disposed = true;
      if (retry) clearTimeout(retry);
      if (scrollCheckRef.current) clearTimeout(scrollCheckRef.current);
      element.removeEventListener("wheel", scrollGesture, true);
      element.removeEventListener("mouseup", scrollGesture, true);
      element.removeEventListener("paste", imagePaste, true);
      viewport.removeEventListener("dragover", dragOver);
      viewport.removeEventListener("dragleave", dragLeave);
      viewport.removeEventListener("drop", dropListener);
      observer.disconnect();
      detachDragSelection();
      linkHover.leave();
      input.dispose();
      selection.dispose();
      clipboardSelection.dispose();
      bufferChange.dispose();
      terminalRef.current = null;
      resizeRef.current = null;
      channelRef.current = null;
      socket?.disconnect();
      terminal.dispose();
    };
  }, [sessionId, shell, cache, linkHover]);
  useEffect(() => {
    // The live and view-only renderers keep separate scroll positions.
    setScrolled(false);
    if (mine) checkScrollRef.current();
  }, [mine]);
  useEffect(() => {
    // Control reveals the live terminal. Focus after React commits that change.
    if (mine && terminalRef.current?.element?.getClientRects().length) {
      resizeRef.current?.();
      terminalRef.current.focus();
    }
  }, [mine]);
  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    terminal.options.mouseEventsRequireAlt = selectMode;
    if (!selectMode) terminal.clearSelection();
  }, [selectMode, sessionId, shell, cache]);
  useEffect(() => {
    const terminal = terminalRef.current;
    if (terminal) terminal.options.scrollback = scrollback;
  }, [sessionId, shell, scrollback]);
  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    return applyTerminalFont(terminal, preferences, () =>
      resizeRef.current?.(),
    );
  }, [sessionId, shell, cache, preferences.font_family, preferences.font_size]);
  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    terminal.options.cursorStyle = preferences.cursor_style;
    // Unfocused, xterm otherwise draws a hollow box over the character.
    terminal.options.cursorInactiveStyle = preferences.cursor_style;
    terminal.options.cursorBlink = preferences.cursor_blink;
  }, [sessionId, preferences.cursor_style, preferences.cursor_blink]);
  return (
    <>
      {sessionTabs}
      <section
        className="agent-terminal-section"
        aria-label={label ?? (shell ? "Workspace terminal" : "Agent terminal")}
        onKeyDownCapture={(event) => {
          if (event.key !== "Escape" || !textSelectionActive) return;
          event.preventDefault();
          event.stopPropagation();
          exitTextSelection();
        }}
        onKeyDown={(event) => {
          // Open menus and the rename input stop Esc before it reaches here.
          // The controlling terminal handles Esc and Enter in its key handler.
          // Enter on a focused control, such as a toolbar button, keeps its action.
          if (
            !scrolled ||
            !returnsToLive(event) ||
            (event.key === "Enter" &&
              (event.target as HTMLElement).closest(
                "button, a, input, select, textarea:not(.xterm-helper-textarea)",
              )) ||
            terminalRef.current?.element?.contains(event.target as Node)
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          jumpToBottom();
        }}
        onCopyCapture={(event) => {
          if (showText) return;
          const selected =
            viewOnlyTerminalRef.current?.getSelection() ||
            historySelectionRef.current ||
            terminalRef.current?.getSelection();
          if (!selected) return;
          event.preventDefault();
          event.stopPropagation();
          void copyText(selected);
        }}
      >
        <div className="agent-terminal-toolbar">
          <div
            className="agent-terminal-tools"
            onKeyDown={(event) => {
              // Esc returns from the toolbar to the terminal. When scrolled
              // back, the section's handler also jumps to live output.
              if (event.key !== "Escape" || scrolled) return;
              event.preventDefault();
              event.stopPropagation();
              (showText
                ? textRef.current
                : viewOnlyTerminalRef.current || terminalRef.current
              )?.focus();
            }}
          >
            <button
              className="secondary terminal-icon-button"
              title={
                mine
                  ? "Release control and return to view-only"
                  : "Take control of this terminal"
              }
              aria-label={mine ? "Release control" : "Take control"}
              aria-pressed={mine}
              disabled={ended || (!mine && connection !== "Connected")}
              onClick={() =>
                channelRef.current
                  ?.push(
                    mine ? "release_control" : "control",
                    mine ? {} : { takeover: true },
                  )
                  .receive("error", (payload) => setError(payload.message))
              }
            >
              <TerminalToolbarIcon name="control" />
            </button>
            {onToggleFullScreen && (
              <TerminalFullscreenButton
                active={fullScreen}
                onClick={onToggleFullScreen}
              />
            )}
            <button
              type="button"
              className="secondary terminal-icon-button"
              title={
                hasSelection
                  ? "Copy selection"
                  : "Copy output (selected text, or all output if nothing is selected)"
              }
              aria-label={hasSelection ? "Copy selection" : "Copy output"}
              data-copied={copied}
              onClick={copyOutput}
            >
              <TerminalToolbarIcon name={copied ? "check" : "copy"} />
            </button>
            <button
              id={`select-mode-${sessionId}`}
              type="button"
              className="secondary terminal-icon-button terminal-select-mode"
              aria-label={
                textSelectionActive ? "Exit text selection" : "Select text"
              }
              aria-pressed={textSelectionActive}
              aria-controls={`terminal-${sessionId}`}
              title={
                textSelectionActive
                  ? "Exit text selection without changing the scroll position"
                  : "Select text from terminal history"
              }
              onClick={() => {
                if (textSelectionActive) exitTextSelection();
                else {
                  setSelectMode(true);
                  loadHistory();
                }
              }}
            >
              <TerminalToolbarIcon name="select" />
            </button>
            <button
              type="button"
              className="secondary terminal-icon-button"
              title={
                showText
                  ? "Hide text view"
                  : "Text view: show output for browser selection and copying"
              }
              aria-label={showText ? "Hide text view" : "Text view"}
              aria-expanded={showText}
              aria-controls={`terminal-text-${sessionId}`}
              onClick={() => {
                if (showText) exitTextSelection(true);
                else loadHistory();
                setCopyStatus("");
              }}
            >
              <TerminalToolbarIcon name="text" />
            </button>
            <button
              id={`clear-history-${sessionId}`}
              type="button"
              className="secondary terminal-icon-button"
              disabled={
                !mine || ended || connection !== "Connected" || clearingHistory
              }
              aria-label={
                clearingHistory ? "Clearing scrollback" : "Clear scrollback"
              }
              title="Clear scrollback buffer"
              aria-busy={clearingHistory}
              onClick={() => {
                setClearingHistory(true);
                channelRef.current
                  ?.push("clear_history", {})
                  .receive("ok", () => {
                    setClearingHistory(false);
                    setError("");
                  })
                  .receive("error", (reply: { message: string }) => {
                    setClearingHistory(false);
                    setError(reply.message);
                  })
                  .receive("timeout", () => {
                    setClearingHistory(false);
                    setError("Clearing scrollback timed out. Try again.");
                  });
              }}
            >
              <TerminalToolbarIcon name="clear" busy={clearingHistory} />
            </button>
            <button
              id={`font-smaller-${sessionId}`}
              type="button"
              className="secondary terminal-icon-button"
              title={`Smaller text (${fontSize - 1}px, this terminal only until saved)`}
              aria-label="Smaller text"
              disabled={fontSize <= minFontSize}
              onClick={() => setFontOverride(fontSize - 1)}
            >
              <TerminalToolbarIcon name="fontDown" />
            </button>
            <button
              id={`font-larger-${sessionId}`}
              type="button"
              className="secondary terminal-icon-button"
              title={`Larger text (${fontSize + 1}px, this terminal only until saved)`}
              aria-label="Larger text"
              disabled={fontSize >= maxFontSize}
              onClick={() => setFontOverride(fontSize + 1)}
            >
              <TerminalToolbarIcon name="fontUp" />
            </button>
            <select
              id={`font-family-${sessionId}`}
              className="terminal-font-select"
              title="Font family (this terminal only until saved)"
              aria-label="Font family"
              value={fontFamily}
              onChange={(event) => setFamilyOverride(event.target.value)}
            >
              {terminalFontFamilies(fontFamily).map((family) => (
                <option key={family} value={family}>
                  {terminalFontFamilyLabel(family)}
                </option>
              ))}
            </select>
            {fontChanged && (
              <button
                id={`font-save-${sessionId}`}
                type="button"
                className="secondary terminal-icon-button"
                title={
                  fontSizeSavable
                    ? `Save ${terminalFontFamilyLabel(fontFamily)} ${fontSize}px as your terminal font`
                    : `Saved font sizes are ${minSavedFontSize}–${maxSavedFontSize}px`
                }
                aria-label="Save font to terminal settings"
                aria-busy={savingFont}
                disabled={!fontSizeSavable || savingFont}
                onClick={async () => {
                  const savingSessionId = sessionId;
                  setSavingFont(true);
                  try {
                    const saved = await saveTerminalSettings({
                      ...savedPreferences,
                      font_family: fontFamily,
                      font_size: fontSize,
                    });
                    cache.setQueryData(["terminal-settings"], saved);
                    updateFontOverride(savingSessionId, null);
                    setError("");
                    setCopyStatus("Saved terminal font");
                  } catch (saveError) {
                    setError(
                      saveError instanceof Error
                        ? saveError.message
                        : "Could not save the font",
                    );
                  } finally {
                    setSavingFont(false);
                  }
                }}
              >
                <TerminalToolbarIcon name="fontSave" busy={savingFont} />
              </button>
            )}
          </div>
          <div className="agent-terminal-status">
            {copyStatus && <span role="status">{copyStatus}</span>}
            <span role="status">
              {resumed === sessionId && !ended && (
                <span className="minions-resumed">
                  <span className="minions-resumed-cursor" aria-hidden="true" />
                  Resumed terminal connected
                </span>
              )}
            </span>
            <span role="status">
              {connection !== "Connected" && `${connection} · `}
              {mine ? "You control the terminal" : "View only"}
            </span>
          </div>
        </div>
        {error && (
          <p className="agent-error" role="alert">
            {error}
          </p>
        )}
        <div
          className={[
            "agent-terminal-viewport",
            dropping && "agent-terminal-drop-target",
          ]
            .filter(Boolean)
            .join(" ")}
          hidden={showText}
        >
          <div
            ref={container}
            className="agent-terminal"
            id={`terminal-${sessionId}`}
            hidden={showText || (!mine && connection === "Connected")}
          />
          {!mine &&
            connection === "Connected" &&
            !showText &&
            channelRef.current && (
              <ViewOnlyTerminal
                id={`view-only-terminal-${sessionId}`}
                channel={channelRef.current}
                preferences={preferences}
                scrollback={scrollback}
                terminalRef={viewOnlyTerminalRef}
                refreshRef={refreshHistoryRef}
                linkHover={linkHover}
                onSelection={setHasSelection}
                onScrolled={setScrolled}
                onCopy={copyText}
                onError={setError}
              />
            )}
          {linkCard}
          {scrolled &&
            !ended &&
            connection === "Connected" &&
            jumpButtonPositions.map((position) =>
              position === "center" ? (
                <button
                  key={position}
                  id={`jump-to-bottom-${sessionId}`}
                  type="button"
                  className="jump-button terminal-jump-button"
                  aria-label="Jump to bottom"
                  aria-keyshortcuts="Escape Enter"
                  aria-describedby={`jump-to-bottom-hint-${sessionId}`}
                  onClick={jumpToBottomAndFocus}
                >
                  <TerminalToolbarIcon name="bottom" />
                  <span
                    id={`jump-to-bottom-hint-${sessionId}`}
                    className="jump-button-hint"
                    role="tooltip"
                  >
                    Jump to bottom (Esc or Enter)
                  </span>
                </button>
              ) : (
                <button
                  key={position}
                  type="button"
                  className={`jump-button terminal-jump-button jump-button-${position}`}
                  tabIndex={-1}
                  aria-hidden="true"
                  onClick={jumpToBottomAndFocus}
                >
                  <TerminalToolbarIcon name="bottom" />
                </button>
              ),
            )}
        </div>
        {!shell && exited !== null && !ended && (
          <ExitedSessionBar
            sessionId={sessionId}
            code={exited}
            label={agentName}
            onClosed={() => onClosedRef.current?.()}
          />
        )}
        {showText && (
          <div
            className="agent-terminal-text-view"
            id={`terminal-text-${sessionId}`}
          >
            <div className="agent-terminal-toolbar">
              <span>
                History snapshot · drag past an edge to scroll and select
              </span>
              <button
                type="button"
                className="secondary terminal-icon-button"
                aria-label="Refresh text"
                title="Refresh text"
                onClick={() => {
                  loadHistory();
                }}
              >
                <TerminalToolbarIcon name="refresh" />
              </button>
            </div>
            <textarea
              ref={textRef}
              aria-label="Terminal output text"
              readOnly
              autoFocus
              spellCheck={false}
              value={outputText}
              onCopy={(event) => {
                const field = event.currentTarget;
                if (field.selectionStart === field.selectionEnd) return;
                event.preventDefault();
                void copyText(
                  field.value.slice(field.selectionStart, field.selectionEnd),
                );
              }}
              onClick={(event) => {
                const field = event.currentTarget;
                if (
                  selectMode &&
                  event.detail === 1 &&
                  field.selectionStart === field.selectionEnd
                ) {
                  exitTextSelection();
                }
              }}
              style={{
                fontFamily: terminalFontFamily(preferences.font_family),
                fontSize: preferences.font_size,
              }}
            />
          </div>
        )}
      </section>
    </>
  );
}
