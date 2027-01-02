import React from "react";

export function TerminalFullscreenButton({
  active,
  onClick,
}: {
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="secondary terminal-icon-button terminal-fullscreen-button"
      aria-label={active ? "Exit full screen" : "Full screen"}
      title={active ? "Exit full screen" : "Full screen"}
      aria-pressed={active}
      onClick={onClick}
    >
      {/* One icon for both states: the button looks pressed in full screen. */}
      <span className="hero-arrows-pointing-out size-3.5" aria-hidden="true" />
    </button>
  );
}
