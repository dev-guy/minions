import React, { useEffect, useRef, useState } from "react";
import { FilterCountChip } from "./filter_count_chip";
import { fuzzyMatch, fuzzyRank } from "./fuzzy_match";

export type WorkspaceFilterProps = {
  field: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
};

// One tooltip shared by a filter's buttons. It is a popover, so it shows above
// everything on the page and the panel's edges can't cut it off.
function useFilterTooltip() {
  const ref = useRef<HTMLSpanElement>(null);
  const hide = () => {
    const tip = ref.current;
    if (tip?.matches(":popover-open")) tip.hidePopover();
  };
  const show = (button: HTMLElement, text?: string) => {
    const tip = ref.current;
    if (!tip || !text) return;
    tip.textContent = text;
    if (!tip.matches(":popover-open")) tip.showPopover();
    const at = button.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const right = document.documentElement.clientWidth - width - 8;
    const above = at.top - height - 6;
    tip.style.left = `${Math.max(8, Math.min(at.left, right))}px`;
    tip.style.top = `${above < 8 ? at.bottom + 6 : above}px`;
  };
  // It doesn't follow its button, so scrolling closes it.
  useEffect(() => {
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", hide, { capture: true });
  }, []);
  return { ref, show, hide };
}

// Lines an open menu up with its control's right edge when it would otherwise
// reach past the panel's right edge.
function alignMenu(menu: HTMLElement | null) {
  const control = menu?.closest(".workspace-filter-control");
  const panel = menu?.closest(".panel");
  if (!menu || !control || !panel) return;
  const { left, right } = control.getBoundingClientRect();
  const bounds = panel.getBoundingClientRect();
  const width = menu.offsetWidth;
  const alignEnd = left + width > bounds.right && right - width >= bounds.left;
  menu.dataset.align = alignEnd ? "end" : "start";
}

// A labelled row of toggle buttons; pressing the selected one clears it. With
// multiple, several can be pressed at once, saved as a comma-separated list.
export function WorkspaceChoiceFilter({
  field,
  label,
  value,
  onChange,
  options,
  idPrefix = "workspace",
  multiple = false,
}: WorkspaceFilterProps & {
  options: { value: string; label: React.ReactNode; title?: string }[];
  idPrefix?: string;
  multiple?: boolean;
}) {
  const id = `${idPrefix}-${field}`;
  const tooltip = useFilterTooltip();
  const selected = value.split(",").filter(Boolean);
  const pressed = (option: string) =>
    multiple ? selected.includes(option) : value === option;
  const toggle = (option: string) =>
    multiple
      ? // Keep the options' order so the saved value doesn't depend on clicks.
        options
          .map((o) => o.value)
          .filter((o) =>
            o === option ? !selected.includes(o) : selected.includes(o),
          )
          .join(",")
      : value === option
        ? ""
        : option;
  return (
    <div className="workspace-filter-choice">
      <span className="workspace-filter-label" id={`${id}-label`}>
        {label}
      </span>
      <div
        id={`${id}-filter`}
        className="workspace-segmented-filter"
        role="group"
        aria-labelledby={`${id}-label`}
      >
        {options.map((option, index) => (
          <button
            key={option.value}
            id={`${id}-${option.value.replace(" ", "-")}`}
            type="button"
            aria-pressed={pressed(option.value)}
            aria-description={option.title}
            onMouseEnter={(event) =>
              tooltip.show(event.currentTarget, option.title)
            }
            onMouseLeave={tooltip.hide}
            onFocus={(event) => {
              if (event.currentTarget.matches(":focus-visible"))
                tooltip.show(event.currentTarget, option.title);
            }}
            onBlur={tooltip.hide}
            onClick={() => onChange(toggle(option.value))}
            onKeyDown={(event) => {
              const directions: Record<string, number> = {
                ArrowRight: 1,
                ArrowDown: 1,
                ArrowLeft: -1,
                ArrowUp: -1,
              };
              const step = directions[event.key];
              if (!step) return;
              event.preventDefault();
              const next =
                options[(index + step + options.length) % options.length];
              // Arrows pick the next choice; with several allowed they only
              // move focus, and Space or Enter toggles.
              if (!multiple) onChange(next.value);
              document
                .getElementById(`${id}-${next.value.replace(" ", "-")}`)
                ?.focus();
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      <span
        ref={tooltip.ref}
        popover="manual"
        className="filter-tooltip"
        aria-hidden="true"
      />
    </div>
  );
}

export function WorkspaceSearchFilter({
  field,
  label,
  value,
  onChange,
  idPrefix = "workspace",
}: WorkspaceFilterProps & { idPrefix?: string }) {
  const id = `${idPrefix}-${field}-filter`;
  return (
    <div className="workspace-filter-field">
      <label className="workspace-filter-label" htmlFor={id}>
        {label}
      </label>
      <div className="workspace-filter-control">
        <input
          id={id}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <WorkspaceFilterClear
          field={field}
          label={label.toLowerCase()}
          value={value}
          onClear={() => onChange("")}
          idPrefix={idPrefix}
        />
      </div>
    </div>
  );
}

export function WorkspaceFilterClear({
  field,
  label,
  value,
  onClear,
  idPrefix = "workspace",
}: {
  field: string;
  label: string;
  value: string;
  onClear: () => void;
  idPrefix?: string;
}) {
  if (!value) return null;
  return (
    <button
      id={`clear-${idPrefix}-${field}-filter`}
      type="button"
      className="quiet workspace-filter-clear"
      aria-label={`Clear ${label} filter`}
      title={`Clear ${label} filter`}
      onClick={() => {
        onClear();
        document.getElementById(`${idPrefix}-${field}-filter`)?.focus();
      }}
    >
      <span aria-hidden="true">×</span>
    </button>
  );
}

// A labelled dropdown of choices; the empty choice shows everything.
export function WorkspaceSelectFilter({
  field,
  label,
  value,
  onChange,
  options,
  idPrefix = "workspace",
}: WorkspaceFilterProps & {
  options: { value: string; label: string }[];
  idPrefix?: string;
}) {
  const id = `${idPrefix}-${field}-filter`;
  return (
    <div className="workspace-filter-field">
      <label className="workspace-filter-label" htmlFor={id}>
        {label}
      </label>
      <div className="workspace-filter-control">
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="" hidden>
            &nbsp;
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <WorkspaceFilterClear
          field={field}
          label={label.toLowerCase()}
          value={value}
          onClear={() => onChange("")}
          idPrefix={idPrefix}
        />
      </div>
    </div>
  );
}

// A labelled dropdown of checkboxes; none checked shows everything, and a chip
// counts the checked ones. The selection keeps the options' order so it
// doesn't depend on clicks.
export function WorkspaceMultiSelectFilter({
  field,
  label,
  value,
  onChange,
  options,
  idPrefix = "workspace",
}: {
  field: string;
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  options: { value: string; label: string }[];
  idPrefix?: string;
}) {
  const id = `${idPrefix}-${field}`;
  return (
    <div className="workspace-filter-field">
      <span className="workspace-filter-label" id={`${id}-label`}>
        {label}
      </span>
      <div className="workspace-filter-control">
        <details
          id={`${id}-filter`}
          className="ticket-search-filter workspace-status-filter"
          onToggle={(event) => {
            if (event.currentTarget.open)
              alignMenu(
                event.currentTarget.querySelector<HTMLElement>(
                  ".ticket-search-filter-menu",
                ),
              );
          }}
        >
          <summary
            id={`${id}-filter-toggle`}
            aria-labelledby={`${id}-label ${id}-filter-toggle`}
          >
            {value.length === 0 ? (
              <span className="muted">Any</span>
            ) : (
              <FilterCountChip
                id={`clear-${id}-selections`}
                count={value.length}
                noun="selection"
                clearLabel={`Clear ${label.toLowerCase()}`}
                onClear={() => onChange([])}
              />
            )}
          </summary>
          <div className="ticket-search-filter-menu">
            <div
              className="ticket-search-filter-options"
              role="group"
              aria-labelledby={`${id}-label`}
            >
              {options.map((option) => (
                <label key={option.value}>
                  <input
                    id={`${id}-${option.value.replace(/[^A-Za-z0-9_-]/g, "-")}`}
                    type="checkbox"
                    checked={value.includes(option.value)}
                    onChange={(event) =>
                      onChange(
                        options
                          .map((o) => o.value)
                          .filter((o) =>
                            o === option.value
                              ? event.target.checked
                              : value.includes(o),
                          ),
                      )
                    }
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
            <button
              id={`clear-${id}-filter`}
              type="button"
              className="quiet small"
              disabled={!value.length}
              onClick={() => onChange([])}
            >
              Clear {label.toLowerCase()}
            </button>
          </div>
        </details>
      </div>
    </div>
  );
}

// Shows `text` with the characters matching `query` emphasized.
function Highlighted({ text, query }: { text: string; query: string }) {
  const indexes = new Set(fuzzyMatch(text, query) ?? []);
  return (
    <>
      {[...text].map((char, index) =>
        indexes.has(index) ? <mark key={index}>{char}</mark> : char,
      )}
    </>
  );
}

// A text filter that suggests known names. Typing narrows the suggestions
// fuzzily (characters in order); the typed text filters too.
export function WorkspaceComboboxFilter({
  field,
  label,
  value,
  onChange,
  options,
  idPrefix = "workspace",
}: WorkspaceFilterProps & { options: string[]; idPrefix?: string }) {
  const id = `${idPrefix}-${field}-filter`;
  const listId = `${id}-options`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = fuzzyRank([...new Set(options)], value);
  const expanded = open && matches.length > 0;
  const choose = (option: string) => {
    onChange(option);
    setOpen(false);
    setActive(-1);
  };
  const move = (step: number) => {
    setOpen(true);
    setActive((current) => {
      const next = (current + step + matches.length + 1) % (matches.length + 1);
      // The extra slot past the last option returns focus to the typed text.
      const index = next === matches.length ? -1 : next;
      if (index >= 0)
        document
          .getElementById(`${listId}-${index}`)
          ?.scrollIntoView({ block: "nearest" });
      return index;
    });
  };
  return (
    <div className="workspace-filter-field">
      <label className="workspace-filter-label" htmlFor={id}>
        {label}
      </label>
      <div className="workspace-filter-control">
        <input
          id={id}
          type="search"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={
            expanded && active >= 0 ? `${listId}-${active}` : undefined
          }
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            setActive(-1);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              move(event.key === "ArrowDown" ? 1 : -1);
            } else if (event.key === "Enter" && expanded && active >= 0) {
              event.preventDefault();
              choose(matches[active]);
            } else if (event.key === "Escape" && expanded) {
              // The first Escape closes the list; the next clears the text.
              event.preventDefault();
              setOpen(false);
              setActive(-1);
            }
          }}
        />
        <WorkspaceFilterClear
          field={field}
          label={label.toLowerCase()}
          value={value}
          onClear={() => onChange("")}
          idPrefix={idPrefix}
        />
        {expanded && (
          <ul
            ref={alignMenu}
            id={listId}
            role="listbox"
            aria-label={`${label} suggestions`}
            className="workspace-combobox-options"
          >
            {matches.map((option, index) => (
              <li
                key={option}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                // Keeps focus in the input so blur doesn't close the list first.
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(option)}
              >
                <Highlighted text={option} query={value} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// Saved as "" for either, "none" or "some". A session is an agent session or a
// shell, opened from any account.
export function SessionsFilter({
  idPrefix,
  label = "Sessions",
  value,
  onChange,
}: {
  idPrefix: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <WorkspaceChoiceFilter
      idPrefix={idPrefix}
      field="sessions"
      label={label}
      value={value}
      onChange={onChange}
      options={[
        { value: "none", label: "None", title: "No open session" },
        {
          value: "some",
          label: "Some",
          title: "At least one open session",
        },
      ]}
    />
  );
}

export const hasSession = (value: string) =>
  value === "" ? undefined : value === "some";
