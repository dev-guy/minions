import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Ticket } from "./api";

const TicketDescriptionPreview = React.lazy(
  () => import("./ticket_description_preview"),
);

// How long the pointer or focus rests on the eye before the whole description shows.
const HOVER_DELAY_MS = 2000;
// Grace period for moving the pointer from the eye onto the preview.
const LEAVE_DELAY_MS = 200;

// Eye button that opens a ticket's description dialog on click, and previews the
// whole description after resting on it for two seconds.
export function TicketDescriptionButton({
  ticket,
  id,
  onOpen,
}: {
  ticket: Pick<Ticket, "id" | "identifier" | "title" | "description">;
  id?: string;
  onOpen: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<React.CSSProperties>({});
  const clear = () => window.clearTimeout(timer.current);
  const schedule = (next: boolean, delay: number) => {
    clear();
    timer.current = window.setTimeout(() => setOpen(next), delay);
  };
  const show = () => schedule(true, HOVER_DELAY_MS);
  const hide = () => schedule(false, LEAVE_DELAY_MS);
  useEffect(() => clear, []);
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const rect = button.current.getBoundingClientRect();
    const below = rect.top < window.innerHeight / 2;
    const left = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - 12 - 480),
    );
    setPosition(
      below
        ? { left, top: rect.bottom + 6 }
        : { left, bottom: window.innerHeight - rect.top + 6 },
    );
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    // The preview is placed once, so any scroll would leave it behind.
    const onScroll = (event: Event) => {
      if (!(event.target as Element)?.closest?.(".ticket-description-preview"))
        setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);
  const previewId = `ticket-description-preview-${ticket.id}`;
  return (
    <>
      <button
        ref={button}
        id={id}
        type="button"
        className="table-icon-button table-icon-button-small"
        aria-label={`View the description of ${ticket.identifier}`}
        aria-describedby={open ? previewId : undefined}
        data-tooltip={
          open
            ? undefined
            : ticket.description
              ? "View description"
              : "View ticket (no description)"
        }
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={() => {
          clear();
          setOpen(false);
          onOpen();
        }}
      >
        <span className="hero-eye size-3.5" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            id={previewId}
            role="tooltip"
            className="ticket-description-preview ticket-description-body"
            style={position}
            onMouseEnter={clear}
            onMouseLeave={hide}
          >
            <strong className="ticket-description-preview-title">
              {ticket.identifier} · {ticket.title}
            </strong>
            {ticket.description ? (
              <React.Suspense fallback={<p className="muted">Loading…</p>}>
                <TicketDescriptionPreview description={ticket.description} />
              </React.Suspense>
            ) : (
              <p className="muted">This ticket has no description.</p>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
