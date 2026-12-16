import { useState } from "react";
import {
  ticketSystemLabel,
  searchSystemSelection,
  type SearchSystem,
  type TicketSession,
} from "./ticket_reference";

export function useSearchSystems(
  systems: SearchSystem[] = [],
  session?: TicketSession,
) {
  const [selection, setSelection] = useState<string[] | null>(null);
  const { available, selected } = searchSystemSelection(
    systems,
    session,
    selection,
  );
  return { available, selected, setSelection };
}

export function SearchSystems({
  systems,
  onChange,
}: {
  systems: ReturnType<typeof useSearchSystems>;
  onChange: () => void;
}) {
  const { available, selected, setSelection } = systems;
  if (!available.length)
    return (
      <p role="status">
        Connect or enable a ticket system in Settings → Tickets to search.
      </p>
    );
  return (
    <div
      className="ticket-search-filter-bar ticket-systems"
      role="group"
      aria-label="Systems to search"
    >
      <strong>Search in</strong>
      {available.map((system) => {
        const checked = selected.includes(system);
        return (
          <label key={system.id}>
            <input
              type="checkbox"
              checked={checked}
              onChange={() => {
                const ids = selected.map((s) => s.id);
                const next = checked
                  ? ids.filter((id) => id !== system.id)
                  : [...ids, system.id];
                setSelection(next.length === available.length ? null : next);
                onChange();
              }}
            />
            {ticketSystemLabel(system)}
          </label>
        );
      })}
      {selected.length !== available.length && (
        <button
          type="button"
          className="quiet small"
          onClick={() => {
            setSelection(null);
            onChange();
          }}
        >
          Select all
        </button>
      )}
    </div>
  );
}
