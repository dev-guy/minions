import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";

// "CORE · Cycle 42": each team numbers its own cycles, so a plan names a
// cycle with its team. A name without a team matches every team's cycle.
const SEPARATOR = " · ";
const MAX_CYCLES = 20;

type CycleOption = { label: string; url?: string | null };

export const cycleLabel = (team: string | null | undefined, cycle: string) =>
  team ? `${team}${SEPARATOR}${cycle}` : cycle;

// Every Linear cycle, labelled "TEAM · name".
function useLinearCycles(options?: {
  enabled: boolean;
  retryOnMount: boolean;
}) {
  return useQuery({
    ...options,
    queryKey: ["linear-cycles"],
    queryFn: async () =>
      (
        (await unwrap(
          rpc.linearSearchOptions({
            headers: headers(),
            input: { kind: "cycle", teamPrefixes: [] },
          }),
        )) as { options: (CycleOption & { id: string })[] }
      ).options,
    staleTime: 300_000,
    retry: false,
  });
}

const matchesCycle = (label: string, cycle: string) =>
  label === cycle ||
  (!cycle.includes(SEPARATOR) && label.endsWith(`${SEPARATOR}${cycle}`));

// Linear cycle IDs for the plan's cycles.
export function useLinearCycleIds(cycles: string[]) {
  const linear = useLinearCycles();
  return (linear.data ?? [])
    .filter((option) =>
      cycles.some((cycle) => matchesCycle(option.label, cycle)),
    )
    .map((option) => option.id);
}

// The cycles of tracked tickets, including Jira sprints.
function useTrackedCycles(options?: { enabled: boolean }) {
  return useQuery({
    ...options,
    queryKey: ["ticketTeamCycleOptions"],
    queryFn: async () =>
      (
        await unwrap(
          rpc.ticketTeamCycleOptions({
            headers: headers(),
            fields: ["teamKey", "cycle", "cycleUrl"],
          }),
        )
      ).flatMap(({ teamKey, cycle, cycleUrl }): CycleOption[] =>
        cycle ? [{ label: cycleLabel(teamKey, cycle), url: cycleUrl }] : [],
      ),
    staleTime: 60_000,
  });
}

// The page of a cycle in its ticket system, or null when it isn't known. A
// name without a team has a page only when it belongs to one team's cycle.
export function useCycleUrl(label: string, enabled: boolean) {
  // Many links share these queries: a failed one isn't repeated for each.
  const linear = useLinearCycles({ enabled, retryOnMount: false });
  const tracked = useTrackedCycles({ enabled });
  const urls = new Set(
    [...(linear.data ?? []), ...(tracked.data ?? [])].flatMap((option) =>
      option.url && matchesCycle(option.label, label) ? [option.url] : [],
    ),
  );
  return urls.size === 1 ? [...urls][0] : null;
}

// Linear's cycles plus those of tracked tickets, so cycles still show when
// Linear can't be reached.
function useCycleOptions() {
  const linear = useLinearCycles();
  const tracked = useTrackedCycles();
  return {
    options: [
      ...(linear.data ?? []).map((option) => option.label),
      ...(tracked.data ?? []).map((option) => option.label),
    ],
    loading: linear.isPending || tracked.isPending,
    linearFailed: linear.isError,
  };
}

// Cycles by team, teams by name and each team's latest cycle first.
function byTeam(cycles: string[]) {
  const teams = new Map<string, { value: string; name: string }[]>();
  for (const value of new Set(cycles)) {
    const at = value.indexOf(SEPARATOR);
    const team = at < 0 ? "" : value.slice(0, at);
    const name = at < 0 ? value : value.slice(at + SEPARATOR.length);
    teams.set(team, [...(teams.get(team) ?? []), { value, name }]);
  }
  return [...teams]
    .sort(([a], [b]) => (a && b ? a.localeCompare(b) : a ? -1 : 1))
    .map(([team, items]) => ({
      team,
      cycles: items.sort((a, b) =>
        b.name.localeCompare(a.name, undefined, { numeric: true }),
      ),
    }));
}

export function CycleChips({
  cycles,
  onRemove,
  disabled,
}: {
  cycles: string[];
  onRemove?: (cycle: string) => void;
  disabled?: boolean;
}) {
  return (
    <ul className="plan-cycle-list" aria-label="Chosen cycles">
      {cycles.map((cycle) => (
        <li
          key={cycle}
          className={`plan-cycle${onRemove ? " plan-cycle-removable" : ""}`}
        >
          {cycle}
          {onRemove && (
            <button
              type="button"
              className="plan-cycle-remove"
              aria-label={`Remove ${cycle}`}
              disabled={disabled}
              onClick={() => onRemove(cycle)}
            >
              <span aria-hidden="true">×</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

// Checkboxes for the cycles of every team; several can be chosen.
export function CyclePicker({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}) {
  const { options, loading, linearFailed } = useCycleOptions();
  const [filter, setFilter] = useState("");
  const typed = filter.trim();
  const full = value.length >= MAX_CYCLES;
  const terms = typed.toLowerCase().split(/\s+/);
  const matches = [...options, ...value].filter((cycle) =>
    terms.every((term) => cycle.toLowerCase().includes(term)),
  );
  const teams = byTeam(matches);
  const toggle = (cycle: string) => {
    if (value.includes(cycle))
      onChange(value.filter((other) => other !== cycle));
    else if (!full) onChange([...value, cycle]);
  };
  return (
    <fieldset className="plan-cycle-picker" id={id} disabled={disabled}>
      <legend>Linear cycles (optional)</legend>
      <p className="muted" id={`${id}-help`}>
        Choose one or more, from any team. The plan then shows which of their
        tickets it leaves out, and can limit its ticket search to them.
      </p>
      <input
        id={`${id}-filter`}
        type="search"
        aria-label="Filter cycles by team or name"
        placeholder="Filter by team or cycle name"
        autoComplete="off"
        maxLength={100}
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        onKeyDown={(event) => {
          // Enter would submit the dialog's form.
          if (event.key === "Enter") event.preventDefault();
        }}
      />
      <div className="plan-cycle-options" aria-describedby={`${id}-help`}>
        {teams.map(({ team, cycles }) => (
          <div
            key={team}
            role="group"
            aria-label={team ? `${team} cycles` : "Cycles of any team"}
          >
            <strong>{team || "Any team"}</strong>
            {cycles.map((cycle) => (
              <label key={cycle.value}>
                <input
                  type="checkbox"
                  checked={value.includes(cycle.value)}
                  disabled={full && !value.includes(cycle.value)}
                  onChange={() => toggle(cycle.value)}
                />
                {cycle.name}
              </label>
            ))}
          </div>
        ))}
        {loading ? (
          <p role="status">Loading cycles…</p>
        ) : (
          teams.length === 0 && (
            <p className="muted">
              {typed ? "No cycles matched." : "No cycles found."}
            </p>
          )
        )}
        {!loading && typed && teams.length === 0 && (
          <button
            type="button"
            className="secondary small"
            id={`${id}-use-typed`}
            disabled={full}
            onClick={() => {
              toggle(typed);
              setFilter("");
            }}
          >
            Use “{typed}” anyway
          </button>
        )}
      </div>
      {/* Below the list, so ticking a cycle doesn't move the others. */}
      <div className="plan-cycles-chosen">
        {value.length > 0 ? (
          <CycleChips cycles={value} onRemove={toggle} disabled={disabled} />
        ) : (
          <span className="muted">No cycles chosen</span>
        )}
      </div>
      {linearFailed && (
        <p className="muted" role="status">
          Couldn&apos;t load cycles from Linear, so only those of tracked
          tickets are listed.
        </p>
      )}
      {full && (
        <p className="muted" role="status">
          A plan holds at most {MAX_CYCLES} cycles.
        </p>
      )}
    </fieldset>
  );
}
