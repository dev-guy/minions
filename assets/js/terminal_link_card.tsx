import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  createLinkHover,
  linkCardPosition,
  linkHref,
  type LinkAnchor,
  type LinkHover,
  type TerminalLink,
} from "./terminal_link_hover";

const modifierKeys = ["Meta", "Control", "Alt", "Shift"];

type Card = { link: TerminalLink; anchor: LinkAnchor };

// Pointing at a terminal link shows a card with its address or path, what a
// click does, and a copy button. A click elsewhere on the card opens the link. Draw `element` inside the terminal's
// viewport, and pass `hover`, which never changes, to registerTerminalLinks.
export function useTerminalLinkCard() {
  const [card, setCard] = useState<Card | null>(null);
  const [hover] = useState(() =>
    createLinkHover(
      (link, anchor) => setCard({ link, anchor }),
      () => setCard(null),
    ),
  );
  useEffect(() => {
    // Using the terminal hides the card, which covers some of its text.
    const dismiss = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest(".terminal-link-card")
      )
        return;
      if (event instanceof KeyboardEvent && modifierKeys.includes(event.key))
        return;
      hover.dismiss();
    };
    const options = { capture: true, passive: true };
    const events = ["pointerdown", "wheel", "keydown"];
    events.forEach((name) => document.addEventListener(name, dismiss, options));
    return () => {
      events.forEach((name) =>
        document.removeEventListener(name, dismiss, options),
      );
      hover.dismiss();
    };
  }, [hover]);
  const element = card && (
    <TerminalLinkCard key={card.link.text} {...card} hover={hover} />
  );
  return { hover, element };
}

function TerminalLinkCard({
  link,
  anchor,
  hover,
}: Card & { hover: LinkHover }) {
  const box = useRef<HTMLDivElement>(null);
  const copy = link.kind === "url" ? "Copy link" : "Copy path";
  const href = linkHref(link);
  const [copied, setCopied] = useState("");
  useLayoutEffect(() => {
    const element = box.current!;
    const frame = element.offsetParent?.getBoundingClientRect();
    if (!frame) return;
    const { left, top } = linkCardPosition(anchor, frame, {
      width: element.offsetWidth,
      height: element.offsetHeight,
    });
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }, [anchor]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(""), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <div
      ref={box}
      className="terminal-link-card"
      onMouseEnter={hover.hold}
      onMouseLeave={hover.release}
      // Keeps the keyboard in the terminal.
      onMouseDown={(event) => event.preventDefault()}
    >
      {href ? (
        <a
          className="terminal-link-card-address"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          draggable={false}
        >
          {link.text}
        </a>
      ) : (
        <span className="terminal-link-card-address">{link.text}</span>
      )}
      <span className="terminal-link-card-actions">
        {link.action && <span>{link.action}</span>}
        <button
          type="button"
          aria-live="polite"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link.text);
              setCopied("Copied");
            } catch {
              setCopied("Copy failed");
            }
          }}
        >
          {copied || copy}
        </button>
      </span>
    </div>
  );
}
