import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { dialogUnderTab } from "./session_tab_close";

// Asks before stopping a session. It stays open, busy, until onConfirm
// settles; the caller reports any failure itself.
export function StopSessionDialog({
  id,
  title,
  description,
  onConfirm,
  onClose,
  children,
  tab,
}: {
  id: string;
  title: string;
  description: string;
  // Shown under the description, such as the session's header links.
  children?: React.ReactNode;
  // The session tab to open under. Without one, the dialog is centered.
  tab?: HTMLElement | null;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // A stop is irreversible, so Cancel takes focus rather than the first link.
    document.getElementById(`${id}-cancel`)?.focus();
    const place = () => {
      const panel = tab?.closest(".session-tabs");
      if (!dialog || !tab || !panel) return;
      const { left, top } = dialogUnderTab(
        tab.getBoundingClientRect(),
        panel.getBoundingClientRect(),
        { width: dialog.offsetWidth, height: dialog.offsetHeight },
        window.innerHeight,
      );
      dialog.style.left = `${left}px`;
      dialog.style.top = `${top}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      dialog?.close();
    };
  }, []);
  // In the body, so the session panel's focus trap and Esc handling leave it
  // be; the host keeps the app's styles without adding a box.
  return createPortal(
    <div className="app-shell dialog-host">
      <dialog
        ref={ref}
        id={id}
        className={tab ? "stop-session-under-tab" : undefined}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.stopPropagation();
        }}
        onCancel={(event) => {
          event.preventDefault();
          if (!stopping) onClose();
        }}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-description`}>{description}</p>
        {children}
        <div className="dialog-footer">
          <button
            id={`${id}-cancel`}
            type="button"
            className="secondary"
            disabled={stopping}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            id={`${id}-confirm`}
            type="button"
            className="danger"
            aria-busy={stopping}
            disabled={stopping}
            onClick={async () => {
              setStopping(true);
              try {
                await onConfirm();
              } finally {
                onClose();
              }
            }}
          >
            {stopping ? "Stopping…" : "Stop session"}
          </button>
        </div>
      </dialog>
    </div>,
    document.body,
  );
}
