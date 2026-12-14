import type { Terminal } from "@xterm/xterm";
import { WebglAddon } from "@xterm/addon-webgl";

// The WebGL renderer draws box-drawing and block characters itself, so
// figures such as Claude Code's logo line up in any font, including fonts
// that lack those glyphs. Without WebGL the terminal keeps its DOM renderer.
export function loadWebglRenderer(terminal: Terminal) {
  try {
    const webgl = new WebglAddon();
    webgl.onContextLoss(() => webgl.dispose());
    terminal.loadAddon(webgl);
  } catch {
    // WebGL is unavailable; the DOM renderer stays in place.
  }
}
