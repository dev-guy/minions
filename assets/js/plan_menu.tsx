import { useRef, useState } from "react";
import { fuzzyMatches } from "./fuzzy_match";

type PlanOption = { id: string; name: string; active: boolean };

// The plan shown, and a menu of the others that typing filters by name.
// Inactive plans come last.
export function PlanMenu({
  plans,
  selected,
  disabled,
  onChoose,
}: {
  plans: PlanOption[];
  selected: string;
  disabled: boolean;
  onChoose: (id: string) => void;
}) {
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const matches = plans.filter((plan) => fuzzyMatches(plan.name, filter));
  const active = matches.filter((plan) => plan.active);
  const inactive = matches.filter((plan) => !plan.active);
  const ordered = [...active, ...inactive];
  const current = ordered[highlighted];
  const show = () => {
    const all = [
      ...plans.filter((plan) => plan.active),
      ...plans.filter((plan) => !plan.active),
    ];
    setFilter("");
    setHighlighted(
      Math.max(
        0,
        all.findIndex((plan) => plan.id === selected),
      ),
    );
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };
  const choose = (id: string) => {
    close();
    if (id !== selected) onChoose(id);
  };
  const option = (plan: PlanOption) => (
    <li
      key={plan.id}
      id={`plan-option-${plan.id}`}
      role="option"
      aria-selected={plan.id === selected}
      data-highlighted={plan === current || undefined}
      // Keeps focus in the filter, so blur doesn't close the menu first.
      onMouseDown={(event) => event.preventDefault()}
      onMouseMove={() => setHighlighted(ordered.indexOf(plan))}
      onClick={() => choose(plan.id)}
    >
      {plan.name}
      {plan.id === selected && <span aria-hidden="true">✓</span>}
    </li>
  );
  return (
    <div
      className="plan-menu"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={toggle}
        id="plan-select"
        type="button"
        className="secondary plan-menu-toggle"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled || plans.length === 0}
        onMouseDown={(event) => {
          // Otherwise the blur closes the menu and this click reopens it.
          if (open) event.preventDefault();
        }}
        onClick={() => (open ? close() : show())}
      >
        <span className="sr-only">Plan: </span>
        <span className="plan-menu-name">
          {plans.find((plan) => plan.id === selected)?.name ?? "No plans yet"}
        </span>
        <span className="hero-chevron-down-mini size-4" aria-hidden="true" />
      </button>
      {open && (
        <div className="plan-menu-popup">
          <input
            id="plan-name-filter"
            type="search"
            role="combobox"
            autoFocus
            autoComplete="off"
            aria-label="Filter plans by name"
            placeholder="Filter by name"
            aria-autocomplete="list"
            aria-expanded
            aria-controls="plan-options"
            aria-activedescendant={
              current ? `plan-option-${current.id}` : undefined
            }
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setHighlighted(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                if (!ordered.length) return;
                const step = event.key === "ArrowDown" ? 1 : -1;
                const next =
                  (highlighted + step + ordered.length) % ordered.length;
                setHighlighted(next);
                document
                  .getElementById(`plan-option-${ordered[next].id}`)
                  ?.scrollIntoView({ block: "nearest" });
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (current) choose(current.id);
              } else if (event.key === "Escape") {
                event.preventDefault();
                close();
              }
            }}
          />
          <ul id="plan-options" role="listbox" aria-label="Plans">
            {active.map(option)}
            {inactive.length > 0 && (
              <li role="presentation">
                <span className="plan-menu-group" id="plan-menu-inactive">
                  Inactive
                </span>
                <ul role="group" aria-labelledby="plan-menu-inactive">
                  {inactive.map(option)}
                </ul>
              </li>
            )}
          </ul>
          {ordered.length === 0 && (
            <p className="muted" role="status">
              No plans matched.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
