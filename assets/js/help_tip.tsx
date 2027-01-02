import React from "react";

// The ? icon at the top of a panel, which explains it on hover or focus.
export function HelpTip({
  id,
  label,
  text,
}: {
  id: string;
  label: string;
  text: string;
}) {
  return (
    <button
      id={id}
      type="button"
      className="table-icon-button table-icon-button-small help-tip"
      aria-label={label}
      aria-description={text}
      data-tooltip={text}
    >
      <span className="hero-question-mark-circle size-3.5" aria-hidden="true" />
    </button>
  );
}
