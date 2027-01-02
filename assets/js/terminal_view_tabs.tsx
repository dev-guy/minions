import React from "react";
import { followLink, routePath } from "./routes";

const views = ["terminal", "help"] as const;
export type TerminalView = (typeof views)[number];
const labels = {
  terminal: "Terminal",
  help: "Terminal help",
};
const icons = {
  terminal: "hero-command-line",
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
  // Shown between the settings link and the Help tab, such as a session error.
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
          {tab === "help" && (
            <>
              <a
                id={`${id}-settings-link`}
                href={routePath({ view: "settings", tab: "terminal" })}
                title="Terminal settings"
                aria-label="Terminal settings"
                className="terminal-icon-tab terminal-settings-tab"
                onClick={(event) => followLink(event)}
              >
                <span className="hero-cog-6-tooth size-4" aria-hidden="true" />
              </a>
              {beforeHelp}
            </>
          )}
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
            // the arrow keys move between Terminal and Help.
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
