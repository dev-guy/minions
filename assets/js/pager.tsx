import React from "react";
import { clampPage } from "./paging";

type PagerProps = {
  // Prefixes the buttons' and the page field's DOM ids.
  id: string;
  label: string;
  className?: string;
  // Zero-based page now shown.
  page: number;
  pageSize: number;
  // Rows on the page now shown.
  shown: number;
  // All matching rows. Without it there is no "of N" and no page field.
  total?: number;
  hasMore: boolean;
  busy?: boolean;
  small?: boolean;
  // Replaces the position text, e.g. "Loading…".
  status?: string;
  // The position text when there are no rows.
  empty?: string;
  onPage: (page: number) => void;
};

// Previous and Next, the rows shown, and, when the total is known, a field to
// go straight to a page.
export function Pager({
  id,
  label,
  className,
  page,
  pageSize,
  shown,
  total,
  hasMore,
  busy = false,
  small = false,
  status,
  empty = "0 rows",
  onPage,
}: PagerProps) {
  const fieldId = `${id}-page`;
  const pages = total === undefined ? undefined : Math.ceil(total / pageSize);
  const first = page * pageSize + 1;
  const position =
    status ??
    (total === undefined
      ? `Page ${page + 1}`
      : total
        ? `${first}–${first + shown - 1} of ${total}`
        : empty);
  const buttonClass = small ? "secondary small" : "secondary";

  return (
    <nav
      className={className ? `pager ${className}` : "pager"}
      aria-label={label}
    >
      <button
        id={`${id}-previous`}
        type="button"
        className={buttonClass}
        aria-busy={busy}
        disabled={page === 0 || busy}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </button>
      <div className="pager-position">
        <span aria-live="polite">{position}</span>
        {pages !== undefined && pages > 1 && (
          <form
            className="pager-jump"
            // Out-of-range numbers go to the nearest page instead of failing.
            noValidate
            // Remounts on each page so the field shows the page reached.
            key={page}
            onSubmit={(event) => {
              event.preventDefault();
              const value = Number(
                new FormData(event.currentTarget).get("page"),
              );
              const next = clampPage(value, pages) - 1;
              if (next !== page) onPage(next);
              else
                (
                  event.currentTarget.elements.namedItem(
                    "page",
                  ) as HTMLInputElement
                ).value = `${page + 1}`;
            }}
          >
            <label htmlFor={fieldId}>Page</label>
            <input
              id={fieldId}
              name="page"
              type="number"
              inputMode="numeric"
              min={1}
              max={pages}
              step={1}
              required
              defaultValue={page + 1}
              disabled={busy}
              aria-describedby={`${fieldId}-of`}
            />
            <span id={`${fieldId}-of`}>of {pages}</span>
            <button
              id={`${id}-go`}
              type="submit"
              className="secondary small"
              disabled={busy}
            >
              Go
            </button>
          </form>
        )}
      </div>
      <button
        id={`${id}-next`}
        type="button"
        className={buttonClass}
        aria-busy={busy}
        disabled={!hasMore || busy}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
