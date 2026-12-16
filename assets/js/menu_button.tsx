import React, { useEffect, useRef, useState } from "react";

export type MenuItem<T extends string> = { id: T; label: string };

// A button that opens a menu of choices, closed by Escape, Tab, a choice or
// a click elsewhere. Arrow keys, Home and End move between the choices.
export function MenuButton<T extends string>({
  id,
  label,
  items,
  disabled,
  busy,
  onSelect,
}: {
  id: string;
  label: string;
  items: MenuItem<T>[];
  disabled?: boolean;
  busy?: boolean;
  onSelect: (item: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const choices = () =>
    Array.from(
      menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ||
        [],
    );
  const close = (focus = true) => {
    setOpen(false);
    if (focus) requestAnimationFrame(() => button.current?.focus());
  };
  useEffect(() => {
    if (!open) return;
    choices()[0]?.focus();
    const dismiss = (event: MouseEvent) => {
      if (
        !menu.current?.contains(event.target as Node) &&
        !button.current?.contains(event.target as Node)
      )
        close(false);
    };
    document.addEventListener("mousedown", dismiss);
    return () => document.removeEventListener("mousedown", dismiss);
  }, [open]);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  return (
    <span className="menu-button">
      <button
        ref={button}
        id={id}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        aria-busy={busy}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        {label}
        <svg
          className="menu-button-caret"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          ref={menu}
          id={`${id}-menu`}
          className="menu-button-menu"
          role="menu"
          aria-labelledby={id}
          onKeyDown={(event) => {
            if (event.key === "Escape" || event.key === "Tab") {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
              }
              close(event.key === "Escape");
              return;
            }
            if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
              return;
            event.preventDefault();
            const all = choices();
            const index = all.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? all.length - 1
                  : (index +
                      (event.key === "ArrowDown" ? 1 : -1) +
                      all.length) %
                    all.length;
            all[next]?.focus();
          }}
        >
          {items.map((item) => (
            <button
              key={item.id}
              id={`${id}-${item.id}`}
              type="button"
              role="menuitem"
              onClick={() => {
                close(false);
                onSelect(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
