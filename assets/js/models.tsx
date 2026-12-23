import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { rpc, headers, unwrap } from "./api";
import {
  harnessesKey,
  harnessLabel,
  useHarnesses,
  type Harness,
} from "./harnesses";

// Models load with the harnesses; refreshing either refreshes both.
export const modelsKey = harnessesKey;

const otherModel = "__other__";

// Pick a saved model for the harness, or choose "Other…" to type a new one.
export function ModelPicker({
  id,
  harnessKey,
  value,
  onChange,
}: {
  id: string;
  harnessKey: string;
  value: string;
  onChange: (model: string) => void;
}) {
  const harnesses = useHarnesses();
  const [custom, setCustom] = useState(false);
  const saved =
    harnesses.data
      ?.find((h) => h.key === harnessKey)
      ?.models.map((m) => m.name) ?? [];
  // Keep a configured model selectable even before it is saved to the list.
  const names =
    !custom && value && !saved.includes(value) ? [value, ...saved] : saved;
  return (
    <span className="model-picker">
      <select
        id={id}
        aria-label="Model"
        required
        value={custom ? otherModel : value}
        onChange={(event) => {
          const choice = event.target.value;
          setCustom(choice === otherModel);
          onChange(choice === otherModel ? "" : choice);
        }}
      >
        {!value && !custom && (
          <option value="" disabled>
            {harnesses.isPending ? "Loading models…" : "Select a model…"}
          </option>
        )}
        {names.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
        <option value={otherModel}>Other…</option>
      </select>
      {custom && (
        <input
          id={`${id}-new`}
          required
          autoFocus
          autoComplete="off"
          aria-label="New model name"
          placeholder={`New ${harnessLabel(harnesses.data, harnessKey)} model`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </span>
  );
}

// One harness's model list, or every harness's when no key is given.
export function ModelLibrary({ harnessKey }: { harnessKey?: string } = {}) {
  const cache = useQueryClient();
  const harnesses = useHarnesses();
  const shown = (harnesses.data ?? []).filter(
    (h) => !harnessKey || h.key === harnessKey,
  );
  const [error, setError] = useState("");
  const refresh = () => cache.invalidateQueries({ queryKey: modelsKey });
  const add = useMutation({
    mutationFn: (input: { name: string; harnessId: string }) =>
      unwrap(rpc.createModel({ headers: headers(), input, fields: ["id"] })),
    onSuccess: refresh,
    onError: (e) => setError(e.message || "Could not add the model"),
  });
  // The new order goes up whole, so a move can't leave two models in one place.
  const reorder = useMutation({
    mutationFn: (input: { harnessId: string; modelIds: string[] }) =>
      unwrap(rpc.reorderModels({ headers: headers(), input })),
    onSettled: refresh,
    onError: (e) => setError(e.message || "Could not reorder the models"),
  });
  const move = (harness: Harness, index: number, offset: -1 | 1) => {
    const ids = harness.models.map((m) => m.id);
    const other = index + offset;
    if (other < 0 || other >= ids.length) return;
    [ids[index], ids[other]] = [ids[other], ids[index]];
    setError("");
    reorder.mutate({ harnessId: harness.id, modelIds: ids });
  };
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(rpc.destroyModel({ headers: headers(), identity: id })),
    onSuccess: refresh,
    onError: (e) => setError(e.message || "Could not remove the model"),
  });
  return (
    <section className="panel settings-note" id="model-library">
      <h3>Models</h3>
      <p className="muted">
        Models offered when you choose one: whatever this harness&apos;s CLI
        accepts as a model. Their order here is their order in every model list.
        A model you enter with Other… for a run or a setting is added
        automatically, at the end.
      </p>
      {harnesses.isPending && <p role="status">Loading models…</p>}
      {harnesses.error && (
        <p role="alert" className="error">
          {harnesses.error.message}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {shown.map((harness) => (
        <div
          key={harness.id}
          className="agent-profile-group"
          id={`model-harness-${harness.key}`}
        >
          {!harnessKey && <h3>{harness.label}</h3>}
          <ul className="model-list">
            {harness.models.length === 0 && (
              <li className="muted">No models yet.</li>
            )}
            {harness.models.map((model, index) => (
              <li key={model.id}>
                <code>{model.name}</code>
                <span className="model-actions">
                  <button
                    type="button"
                    className="secondary small"
                    id={`move-model-up-${model.id}`}
                    aria-label={`Move ${model.name} up`}
                    disabled={index === 0 || reorder.isPending}
                    onClick={() => move(harness, index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="secondary small"
                    id={`move-model-down-${model.id}`}
                    aria-label={`Move ${model.name} down`}
                    disabled={
                      index === harness.models.length - 1 || reorder.isPending
                    }
                    onClick={() => move(harness, index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    id={`remove-model-${model.id}`}
                    aria-label={`Remove ${model.name}`}
                    disabled={remove.isPending}
                    onClick={() => {
                      setError("");
                      remove.mutate(model.id);
                    }}
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <form
            className="model-add"
            id={`add-model-${harness.key}`}
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const name = String(new FormData(form).get("name") || "").trim();
              if (!name) return;
              setError("");
              add.mutate(
                { name, harnessId: harness.id },
                { onSuccess: () => form.reset() },
              );
            }}
          >
            <input
              name="name"
              required
              autoComplete="off"
              aria-label={`New ${harness.label} model`}
              placeholder={`Add ${harness.label} model`}
            />
            <button className="secondary" disabled={add.isPending}>
              Add
            </button>
          </form>
        </div>
      ))}
    </section>
  );
}
