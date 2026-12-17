import React from "react";
import { useElapsed } from "./elapsed_time";

// The top bar's round refresh button. Its tooltip says how old the data is,
// kept current here so the page around it doesn't re-render every second.
export function RefreshButton({
  id,
  busy,
  receivedAt,
  failed = false,
  onClick,
}: {
  id: string;
  busy: boolean;
  receivedAt: number | null;
  // The last load failed; the button is marked and its tooltip says so.
  failed?: boolean;
  onClick: () => void;
}) {
  const elapsed = useElapsed(receivedAt);
  const status = busy ? "Refreshing…" : "Refresh";
  const received = elapsed ? `Received ${elapsed}` : "Awaiting data";
  return (
    <button
      id={id}
      type="button"
      className="header-settings-button header-refresh-button"
      aria-label="Refresh"
      title={[status, failed && "Could not load the latest data", received]
        .filter(Boolean)
        .join("\n")}
      data-failed={failed || undefined}
      disabled={busy}
      aria-busy={busy}
      onClick={onClick}
    >
      <span className="hero-arrow-path size-5" aria-hidden="true" />
    </button>
  );
}
