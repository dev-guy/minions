import React, { useEffect, useRef } from "react";
import { IconButton } from "./icon_button";

// While on, the page behind doesn't scroll and Esc leaves full page, unless a
// dialog or menu used it first.
export function useFullPage(on: boolean, leave: () => void) {
  const latestLeave = useRef(leave);
  useEffect(() => {
    latestLeave.current = leave;
  });
  useEffect(() => {
    if (!on) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector("dialog[open]")
      )
        latestLeave.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [on]);
}

export function FullPageToggle({
  id,
  on,
  tooltip,
  onChange,
}: {
  id: string;
  on: boolean;
  // What full page shows, while it's off.
  tooltip: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="full-page-toggle">
      {on ? (
        <IconButton
          id={id}
          icon="hero-arrows-pointing-in"
          label="Exit full page"
          tooltip="Exit full page (Esc)"
          onClick={() => onChange(false)}
        />
      ) : (
        <IconButton
          id={id}
          icon="hero-arrows-pointing-out"
          label="Full page"
          tooltip={tooltip}
          onClick={() => onChange(true)}
        />
      )}
    </div>
  );
}
