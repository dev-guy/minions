import React from "react";
import { summaryCategories, type SummaryCategory } from "./workspace_summary";

type Counts = Record<SummaryCategory, number | undefined>;

export function WorkspaceSummaryStrip({
  counts,
  active,
  onChange,
  approvalPending,
}: {
  counts: Counts;
  active: SummaryCategory | null;
  onChange: (category: SummaryCategory | null) => void;
  approvalPending: boolean;
}) {
  return (
    <section className="workspace-summary-strip" aria-label="Workspace now">
      <h2>Workspace now</h2>
      <div
        className="workspace-summary-choices"
        role="group"
        aria-label="Quick filters"
      >
        {summaryCategories.map(({ key, label }) => {
          const count = counts[key];
          const detail =
            key === "approval" && count === undefined
              ? approvalPending
                ? "checking inbox"
                : "inbox status unavailable"
              : undefined;
          return (
            <button
              key={key}
              type="button"
              className="secondary small workspace-summary-choice"
              aria-pressed={active === key}
              disabled={active !== key && !count}
              onClick={() => onChange(active === key ? null : key)}
            >
              {count === undefined ? (
                <strong aria-hidden="true">–</strong>
              ) : (
                <strong>{count}</strong>
              )}
              <span>
                {label}
                {detail && ` (${detail})`}
              </span>
            </button>
          );
        })}
        {active && (
          <button
            type="button"
            className="quiet small"
            onClick={() => onChange(null)}
          >
            Clear quick filter
          </button>
        )}
      </div>
    </section>
  );
}
