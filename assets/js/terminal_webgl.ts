import type { Terminal } from "@xterm/xterm";
import { WebglAddon } from "@xterm/addon-webgl";
import { loadTerminalFont } from "./terminal_font";
import {
  terminalFontFamily,
  type TerminalPreferences,
} from "./terminal_settings";

const rendered = new WeakSet<Terminal>();

// The WebGL renderer draws box-drawing and block characters itself, so
// figures such as Claude Code's logo line up in any font, including fonts
// that lack those glyphs. Without WebGL the terminal keeps its DOM renderer.
function loadWebglRenderer(terminal: Terminal) {
  if (rendered.has(terminal)) return;
  rendered.add(terminal);
  try {
    const webgl = new WebglAddon();
    webgl.onContextLoss(() => webgl.dispose());
    terminal.loadAddon(webgl);
  } catch {
    // WebGL is unavailable; the DOM renderer stays in place.
  }
}

// What a terminal starts with, and keeps if its font can't be loaded.
export const fallbackFontFamily = "monospace";

// Sets the terminal's font once it has loaded, and only then starts the WebGL
// renderer. That renderer caches each glyph as first drawn, so drawing before
// the font arrives would mix fallback glyphs, at another height, into the text.
// `resize` refits the terminal to the new cell size. Returns a cancel function.
export function applyTerminalFont(
  terminal: Terminal,
  {
    font_family,
    font_size,
  }: Pick<TerminalPreferences, "font_family" | "font_size">,
  resize: () => void,
) {
  let cancelled = false;
  terminal.options.fontSize = font_size;
  resize();
  void loadTerminalFont(font_family).then((loaded) => {
    if (cancelled) return;
    terminal.options.fontFamily = loaded
      ? terminalFontFamily(font_family)
      : fallbackFontFamily;
    loadWebglRenderer(terminal);
    resize();
  });
  return () => {
    cancelled = true;
  };
}
