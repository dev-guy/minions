import React from "react";

const views = ["terminal", "settings", "help"] as const;
export type TerminalView = (typeof views)[number];
const labels = {
  terminal: "Terminal",
  settings: "Terminal settings",
  help: "Terminal help",
};
const icons = {
  terminal: "hero-command-line",
  settings: "hero-cog-6-tooth",
  help: "hero-question-mark-circle",
};

export function TerminalViewTabs({
  id,
  view,
  onChange,
  beforeHelp,
}: {
  id: string;
  view: TerminalView;
  onChange: (view: TerminalView) => void;
  // Shown between the Settings and Help tabs, such as a session error.
  beforeHelp?: React.ReactNode;
}) {
  return (
    <div
      className="terminal-view-tabs session-view-tabs"
      role="tablist"
      aria-label="Session view"
    >
      {views.map((tab, index) => (
        <React.Fragment key={tab}>
          {tab === "help" && beforeHelp}
          <button
            id={`${id}-${tab}-tab`}
            type="button"
            role="tab"
            title={labels[tab]}
            aria-label={labels[tab]}
            className={`terminal-icon-tab terminal-${tab}-tab`}
            aria-selected={view === tab}
            aria-controls={`${id}-${tab}-panel`}
            // Each tab is a Tab stop, so Tab steps Terminal → Settings → Help;
            // the arrow keys also move between them.
            tabIndex={0}
            onClick={() => onChange(tab)}
            onKeyDown={(event) => {
              if (
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const next =
                event.key === "Home"
                  ? "terminal"
                  : event.key === "End"
                    ? "help"
                    : views[
                        (index +
                          (event.key === "ArrowRight" ? 1 : -1) +
                          views.length) %
                          views.length
                      ];
              onChange(next);
              document.getElementById(`${id}-${next}-tab`)?.focus();
            }}
          >
            <span className={`${icons[tab]} size-4`} aria-hidden="true" />
          </button>
        </React.Fragment>
      ))}
    </div>
  );
}
