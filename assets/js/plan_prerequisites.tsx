import { useState } from "react";
import { headers, rpc, unwrap } from "./api";

export type ClearsOn = "branch" | "merged" | "beta" | "production" | "done";
export type Prerequisite = { itemId: string; clearsOn: ClearsOn };
export type QueuePrerequisite = Prerequisite & {
  met: boolean;
  // Someone cleared it by hand.
  cleared: boolean;
};
export type Suggestion = { itemId: string; source: "blocked_by" | "mentioned" };

type Item = {
  id: string;
  ticketId: string;
  repositoryId: string | null;
  prerequisites: Prerequisite[];
  prerequisitesChecked: boolean;
  dismissed: string[];
  suggestions: Suggestion[];
};

// Earliest first; anything later clears it too.
const STAGES: Record<ClearsOn, string> = {
  branch: "branch ready",
  merged: "PR merged",
  beta: "on beta",
  production: "in production",
  done: "marked Done",
};
const stages = Object.keys(STAGES) as ClearsOn[];

const suggestionText = ({ source }: Suggestion, name: string) =>
  source === "blocked_by"
    ? `Linear says this is blocked by ${name}`
    : `The ticket mentions ${name}`;

// What's still to decide in an edit: not set, for any item of that ticket, or
// dismissed since the plan was read.
const openSuggestions = <T extends Item>(item: T, items: T[]) => {
  const ticketOf = (id: string) => items.find((i) => i.id === id)?.ticketId;
  const covered = new Set(item.prerequisites.map((p) => ticketOf(p.itemId)));
  return item.suggestions.filter(
    ({ itemId }) =>
      ticketOf(itemId) &&
      !covered.has(ticketOf(itemId)) &&
      !item.dismissed.includes(itemId),
  );
};

// An item's prerequisites in the plan's Tickets tab.
export function PrerequisitesEditor<T extends Item>({
  item,
  items,
  name,
  disabled,
  onChange,
}: {
  item: T;
  items: T[];
  name: (item: T) => string;
  disabled: boolean;
  onChange: (
    patch: Partial<
      Pick<Item, "prerequisites" | "prerequisitesChecked" | "dismissed">
    >,
  ) => void;
}) {
  const find = (id: string) => items.find((other) => other.id === id);
  const nameOf = (id: string) => {
    const other = find(id);
    return other ? name(other) : "Removed item";
  };
  const own = name(item);
  const set = item.prerequisites;
  const candidates = items.filter(
    (other) =>
      other.id !== item.id && !set.some(({ itemId }) => itemId === other.id),
  );
  const add = (itemId: string) =>
    onChange({ prerequisites: [...set, { itemId, clearsOn: "merged" }] });
  return (
    <div className="plan-prerequisites">
      <div className="plan-entry-deps">
        <span className="muted">Prerequisites:</span>
        {set.map(({ itemId, clearsOn }) => (
          <span key={itemId} className="plan-prerequisite">
            {nameOf(itemId)}
            <select
              aria-label={`When ${nameOf(itemId)} clears for ${own}`}
              value={clearsOn}
              disabled={disabled}
              onChange={(event) =>
                onChange({
                  prerequisites: set.map((p) =>
                    p.itemId === itemId
                      ? { itemId, clearsOn: event.target.value as ClearsOn }
                      : p,
                  ),
                })
              }
            >
              {stages
                .filter(
                  (stage) =>
                    stage !== "branch" ||
                    clearsOn === "branch" ||
                    (item.repositoryId &&
                      find(itemId)?.repositoryId === item.repositoryId),
                )
                .map((stage) => (
                  <option key={stage} value={stage}>
                    {STAGES[stage]}
                  </option>
                ))}
            </select>
            <button
              type="button"
              className="secondary small"
              aria-label={`Remove prerequisite ${nameOf(itemId)} for ${own}`}
              disabled={disabled}
              onClick={() =>
                onChange({
                  prerequisites: set.filter((p) => p.itemId !== itemId),
                })
              }
            >
              ×
            </button>
          </span>
        ))}
        {candidates.length > 0 && (
          <select
            aria-label={`Add prerequisite for ${own}`}
            value=""
            disabled={disabled}
            onChange={(event) => add(event.target.value)}
          >
            <option value="" disabled>
              Add…
            </option>
            {candidates.map((other) => (
              <option key={other.id} value={other.id}>
                {name(other)}
              </option>
            ))}
          </select>
        )}
        <label
          className="plan-prerequisites-checked"
          title="Tick this once you've looked for anything this ticket has to wait for and added it here. Until then, the queue shows “Prerequisites not checked”. It doesn't block any work."
        >
          <input
            type="checkbox"
            checked={item.prerequisitesChecked}
            disabled={disabled}
            onChange={(event) =>
              onChange({ prerequisitesChecked: event.target.checked })
            }
          />
          Ready
        </label>
      </div>
      {openSuggestions(item, items).map((suggestion) => (
        <p key={suggestion.itemId} className="plan-prerequisite-warning">
          <span>{suggestionText(suggestion, nameOf(suggestion.itemId))}.</span>
          <button
            type="button"
            className="secondary small"
            aria-label={`Add ${nameOf(suggestion.itemId)} as a prerequisite for ${own}`}
            disabled={disabled}
            onClick={() => add(suggestion.itemId)}
          >
            Add
          </button>
          <button
            type="button"
            className="secondary small"
            aria-label={`${nameOf(suggestion.itemId)} is not a prerequisite for ${own}`}
            disabled={disabled}
            onClick={() =>
              onChange({ dismissed: [...item.dismissed, suggestion.itemId] })
            }
          >
            Not a prerequisite
          </button>
        </p>
      ))}
    </div>
  );
}

// An item's prerequisites in the queue, each of which a person can clear.
export function QueuePrerequisites({
  planId,
  itemId,
  prerequisites,
  checked,
  suggestions,
  name,
  editHref,
  onEdit,
  onChanged,
}: {
  planId: string;
  itemId: string;
  prerequisites: QueuePrerequisite[];
  checked: boolean;
  suggestions: Suggestion[];
  name: (id: string) => string;
  // The plan's Tickets tab.
  editHref: string;
  onEdit: React.MouseEventHandler<HTMLAnchorElement>;
  onChanged: () => unknown;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function clear(prerequisiteId: string, cleared: boolean) {
    setBusy(true);
    setError("");
    try {
      await unwrap(
        rpc.clearPlanPrerequisite({
          headers: headers(),
          identity: planId,
          input: { itemId, prerequisiteId, cleared },
        }),
      );
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change it.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="plan-prerequisites">
      {prerequisites.length > 0 ? (
        <div className="plan-entry-deps">
          <span className="muted">Prerequisites:</span>
          {prerequisites.map((p) => (
            <span
              key={p.itemId}
              className={`plan-prerequisite${p.met ? " plan-prerequisite-met" : ""}`}
            >
              <span aria-hidden="true">{p.met ? "✓" : "…"}</span>
              {name(p.itemId)}:{" "}
              {p.cleared
                ? "cleared by hand"
                : p.met
                  ? STAGES[p.clearsOn]
                  : `waiting until ${STAGES[p.clearsOn]}`}
              {(p.cleared || !p.met) && (
                <button
                  type="button"
                  className="secondary small"
                  aria-label={
                    p.cleared
                      ? `Undo clearing ${name(p.itemId)}`
                      : `Mark ${name(p.itemId)} cleared`
                  }
                  disabled={busy}
                  onClick={() => void clear(p.itemId, !p.cleared)}
                >
                  {p.cleared ? "Undo" : "Mark cleared"}
                </button>
              )}
            </span>
          ))}
        </div>
      ) : checked ? (
        <p className="muted">No prerequisites</p>
      ) : (
        <p className="plan-prerequisite-unchecked">
          <a href={editHref} onClick={onEdit}>
            Prerequisites not checked
          </a>
        </p>
      )}
      {suggestions.map((suggestion) => (
        <p key={suggestion.itemId} className="plan-prerequisite-warning">
          <span>
            {suggestionText(suggestion, name(suggestion.itemId))}, which
            isn&apos;t set as a prerequisite.
          </span>
          <a href={editHref} onClick={onEdit}>
            Review
          </a>
        </p>
      ))}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}

// Where a person says the work item is deployed; minions can't see it.
export function DeployedToSelect({
  workItemId,
  deployedTo,
  onChanged,
}: {
  workItemId: string;
  deployedTo: string | null;
  onChanged: () => unknown;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(environment: string | null) {
    setBusy(true);
    setError("");
    try {
      await unwrap(
        rpc.confirmDeployment({
          headers: headers(),
          input: { workItemId, environment },
        }),
      );
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save it.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <select
        id={`deployed-to-${workItemId}`}
        aria-label="Deployed to"
        title="Say where this is deployed"
        value={deployedTo ?? ""}
        disabled={busy}
        aria-busy={busy}
        onChange={(event) => void change(event.target.value || null)}
      >
        <option value="">Not deployed</option>
        <option value="beta">On beta</option>
        <option value="production">In production</option>
      </select>
      {error && (
        <span role="alert" className="error">
          {error}
        </span>
      )}
    </>
  );
}
