import { NumberStepper } from "./number_stepper";
import React, { useEffect, useRef, useState } from "react";
import { useHarnesses } from "./harnesses";
import { HarnessName } from "./harness_name";
import { IconButton } from "./icon_button";
import { useQueryClient } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";
import { HelpTip } from "./help_tip";
import { RowCount } from "./row_count";
import { followLink, modifiedClick, navigate, routePath } from "./routes";
import { PlanDialog } from "./plans";
import { TableRange } from "./table_window";
import { format } from "date-fns";
import { keyFromName, skillCopy } from "./skill_copy";
import {
  skillsKey,
  useSkillDefinitions,
  type SkillDefinition,
  type SkillField,
  type SkillFieldKind,
  type SkillOptionSource,
} from "./skills";
import {
  SamplePromptsEditor,
  samplePromptText,
  toSamplePromptDrafts,
  type SamplePromptDraft,
} from "./sample_prompts";

// Mirrors Minions.Agents.SkillContext.keys/0; the server rejects anything else.
const workspaceValues: [string, string][] = [
  ["ticket.identifier", "Reserved ticket's ID"],
  ["ticket.url", "Reserved ticket's URL"],
  ["ticket.title", "Reserved ticket's title"],
  ["pr.url", "PR for the checkout's branch"],
  ["pr.branch", "That PR's branch"],
  ["branch", "Checkout's current branch"],
  ["repository", "GitHub repository, owner/name"],
  ["checkout.path", "Checkout's path"],
  ["release.latest.tag", "Latest published GitHub release's tag"],
  ["release.latest.name", "Latest published GitHub release's title"],
  ["release.latest.url", "Latest published GitHub release's page"],
  ["git.tag", "Nearest git tag reachable from the checkout's HEAD"],
];

// Mirrors Minions.Agents.SkillTemplate.filters/0.
const templateFilters = "strip_v, bump_major, bump_minor, bump_patch, json";
const placeholderNameRule =
  "Starts with a lowercase letter; then lowercase letters, digits, _ or -. Up to 40 characters.";

const optionSources: Record<SkillOptionSource, string> = {
  releases: "Recent GitHub releases",
  tags: "The checkout's git tags",
  branches: "Branches on origin",
  plans: "Plans",
};

const kindLabels: Record<SkillFieldKind, string> = {
  boolean: "Checkbox",
  select: "Choose one",
  multiselect: "Choose several",
  integer: "Whole number",
  text: "Text",
  pattern: "Text matching a regular expression",
};

// The types the editor offers. "Choose a plan" is stored as a "Choose one" field
// that takes its options from the plans.
const PLAN_TYPE = "plan";
const fieldTypes: [string, string][] = Object.entries(kindLabels).flatMap(
  ([kind, label]): [string, string][] =>
    kind === "multiselect"
      ? [
          [kind, label],
          [PLAN_TYPE, "Choose a plan"],
        ]
      : [[kind, label]],
);
const fieldType = (field: Pick<FieldDraft, "kind" | "optionsFrom">) =>
  field.kind === "select" && field.optionsFrom === "plans"
    ? PLAN_TYPE
    : field.kind;
const fieldTypeLabel = (field: Pick<FieldDraft, "kind" | "optionsFrom">) =>
  fieldTypes.find(([type]) => type === fieldType(field))?.[1];

// Form state: numbers and options stay text until saved.
type FieldDraft = {
  name: string;
  label: string;
  kind: SkillFieldKind;
  required: boolean;
  options: string;
  optionsFrom: SkillOptionSource | "";
  pattern: string;
  min: string;
  max: string;
  multiline: boolean;
  default: string;
  showIf: string;
  help: string;
  placeholder: string;
};
type Draft = {
  id?: string;
  key: string;
  label: string;
  description: string;
  skill: string;
  template: string;
  requires: ("git" | "pr" | "ticket")[];
  branchNot: string;
  needsToken: boolean;
  samplePrompts: SamplePromptDraft[];
  // Harness keys; empty means every harness that runs skills.
  harnesses: string[];
  enabled: boolean;
  position: number;
  fields: FieldDraft[];
};

const toFieldDraft = (field: SkillField): FieldDraft => ({
  name: field.name,
  label: field.label,
  kind: field.kind,
  required: field.required,
  options: (field.options ?? [])
    .map((o) => (o.label === o.value ? o.value : `${o.value} | ${o.label}`))
    .join("\n"),
  optionsFrom: field.optionsFrom ?? "",
  pattern: field.pattern ?? "",
  min: field.min?.toString() ?? "",
  max: field.max?.toString() ?? "",
  multiline: field.multiline,
  default: field.default ?? "",
  showIf: field.showIf ?? "",
  help: field.help ?? "",
  placeholder: field.placeholder ?? "",
});

const toDraft = (skill: SkillDefinition): Draft => ({
  id: skill.id,
  key: skill.key,
  label: skill.label,
  description: skill.description,
  skill: skill.skill,
  template: skill.template,
  requires: skill.requires,
  branchNot: skill.branchNot.join(", "),
  needsToken: skill.needsToken,
  samplePrompts: toSamplePromptDrafts(skill.samplePrompts),
  harnesses: skill.harnesses,
  enabled: skill.enabled,
  position: skill.position,
  fields: skill.fields.map(toFieldDraft),
});

const blankField = (index: number): FieldDraft => ({
  name: `field_${index + 1}`,
  label: `Field ${index + 1}`,
  kind: "text",
  required: false,
  options: "",
  optionsFrom: "",
  pattern: "",
  min: "",
  max: "",
  multiline: false,
  default: "",
  showIf: "",
  help: "",
  placeholder: "",
});

const orNull = (text: string) => (text.trim() === "" ? null : text);
const numberOrNull = (text: string) =>
  text.trim() === "" ? null : Number(text);

function toInput(draft: Draft) {
  return {
    key: draft.key.trim(),
    label: draft.label.trim(),
    description: draft.description,
    skill: draft.skill.trim(),
    template: draft.template,
    requires: draft.requires,
    branchNot: draft.branchNot
      .split(",")
      .map((branch) => branch.trim())
      .filter(Boolean),
    needsToken: draft.needsToken,
    samplePrompts: draft.samplePrompts
      .map((prompt) => prompt.value)
      .filter((prompt) => samplePromptText(prompt) !== ""),
    harnesses: draft.harnesses,
    enabled: draft.enabled,
    position: draft.position,
    fields: draft.fields.map((field) => {
      const choices = field.kind === "select" || field.kind === "multiselect";
      const text = field.kind === "text" || field.kind === "pattern";
      return {
        name: field.name.trim(),
        label: field.label.trim(),
        kind: field.kind,
        required: field.kind === "boolean" ? false : field.required,
        optionsFrom: choices && field.optionsFrom ? field.optionsFrom : null,
        options:
          choices && !field.optionsFrom
            ? field.options
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line) => {
                  const [value, ...label] = line.split("|");
                  return {
                    value: value.trim(),
                    label: label.join("|").trim() || value.trim(),
                  };
                })
            : [],
        pattern: field.kind === "pattern" ? orNull(field.pattern) : null,
        min: field.kind === "integer" ? numberOrNull(field.min) : null,
        max: field.kind === "integer" ? numberOrNull(field.max) : null,
        multiline: text && field.multiline,
        default: orNull(field.default),
        showIf: orNull(field.showIf),
        help: orNull(field.help),
        placeholder: orNull(field.placeholder),
      };
    }),
  };
}

type ImportPreview = {
  json: string;
  fileName: string;
  skills: { key: string; label: string; exists: boolean }[];
};
type ImportResult = { created: string[]; updated: string[]; skipped: string[] };

const transfer = async <T,>(
  operation: "export_skills" | "inspect_skill_import" | "import_skills",
  params: Record<string, unknown>,
) =>
  (await unwrap(
    rpc.agentAction({ headers: headers(), input: { operation, params } }),
  )) as T;

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

function download(json: string) {
  const url = URL.createObjectURL(
    new Blob([json + "\n"], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  // Today in this browser's time zone, as a sortable file name.
  link.download = `minions-skills-${format(new Date(), "yyyy-MM-dd")}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

const importSummary = ({ created, updated, skipped }: ImportResult) =>
  [
    created.length > 0 && `added ${plural(created.length, "skill")}`,
    updated.length > 0 && `overwrote ${updated.length}`,
    skipped.length > 0 && `left ${skipped.length} existing unchanged`,
  ]
    .filter(Boolean)
    .join(", ");

const skillsPath = routePath({ view: "settings", tab: "skills" });
const editSkill = (skill: SkillDefinition) =>
  navigate(routePath({ view: "settings", tab: "skills", skillId: skill.id }));

// skillId names the skill to edit, from the path; without one, the list shows.
export function SkillSettings({ skillId }: { skillId?: string }) {
  const skills = useSkillDefinitions();
  const cache = useQueryClient();
  // A new skill has no ID to put in the path until it's saved.
  const [adding, setAdding] = useState<Draft | null>(null);
  // Going to a skill's path leaves the new one.
  useEffect(() => {
    if (skillId) setAdding(null);
  }, [skillId]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [filter, setFilter] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [overwrite, setOverwrite] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  // Skill IDs in the order being dragged or saved; null shows the stored order.
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);
  // The last moved skill's name and the skill IDs in their order before it.
  // Undoing the move or duplicating a skill drops it.
  const [lastMove, setLastMove] = useState<{
    label: string;
    before: string[];
  } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const refresh = () => cache.invalidateQueries({ queryKey: skillsKey });

  async function run(task: () => Promise<unknown>) {
    setError("");
    setNotice("");
    try {
      await task();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the skill.");
    }
  }

  const place = (skill: SkillDefinition) => {
    const index = order?.indexOf(skill.id) ?? -1;
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  const stored = skills.data ?? [];
  const list = order ? [...stored].sort((a, b) => place(a) - place(b)) : stored;
  const query = filter.trim().toLowerCase();
  // A filtered list doesn't show where a skill would land.
  const canReorder = query === "" && !savingOrder;
  const shown = query
    ? list.filter((skill) =>
        [skill.label, skill.key, skill.skill, skill.description].some((text) =>
          text.toLowerCase().includes(query),
        ),
      )
    : list;
  // Export and delete act only on checked skills the filter shows.
  const selected = shown.filter((skill) => chosen.has(skill.key));
  const selectedCount = selected.length > 0 && (
    <>
      {" "}
      <span className="row-count-chip">{selected.length}</span>
    </>
  );
  const allShownSelected =
    shown.length > 0 && shown.every((skill) => chosen.has(skill.key));
  const toggle = (keys: string[], on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      keys.forEach((key) => (on ? next.add(key) : next.delete(key)));
      return next;
    });

  // Positions are renumbered on every move, so order stays stable after edits.
  async function saveOrder(next: SkillDefinition[]) {
    setOrder(next.map((skill) => skill.id));
    setLastMove(null);
    setSavingOrder(true);
    await run(async () => {
      const saves = await Promise.allSettled(
        next.map((skill, position) =>
          skill.position === position
            ? null
            : unwrap(
                rpc.updateSkillDefinition({
                  headers: headers(),
                  identity: skill.id,
                  input: { position },
                  fields: ["id"],
                }),
              ),
        ),
      );
      const failed = saves.find((save) => save.status === "rejected");
      if (failed) {
        // Some positions may have been stored, so show what the server has.
        await refresh();
        throw failed.reason;
      }
    });
    setSavingOrder(false);
    setOrder(null);
  }

  const moved = (from: number, to: number) => {
    const next = [...list];
    const [skill] = next.splice(from, 1);
    next.splice(to, 0, skill);
    return next;
  };

  // Saves the order after moving one skill, keeping the order before it to undo.
  async function reorder(skill: SkillDefinition, next: SkillDefinition[]) {
    const before = stored.map(({ id }) => id);
    await saveOrder(next);
    setLastMove({ label: skill.label, before });
  }

  function drop() {
    const skill = stored.find(({ id }) => id === dragging);
    setDragging(null);
    // Dropped where it started.
    if (!skill || list.every(({ id }, index) => id === stored[index].id))
      setOrder(null);
    else void reorder(skill, list);
  }

  // Skills added since the move go last.
  function undoReorder() {
    if (!lastMove) return;
    const { before } = lastMove;
    const was = ({ id }: SkillDefinition) =>
      before.includes(id) ? before.indexOf(id) : before.length;
    void saveOrder([...list].sort((a, b) => was(a) - was(b)));
  }

  // The copy goes just below the original.
  async function duplicate(skill: SkillDefinition) {
    const position = list.indexOf(skill) + 1;
    const input = {
      ...skillCopy(
        skill,
        list.map(({ key }) => key),
      ),
      position,
    };
    let next: SkillDefinition[] | null = null;
    setSavingOrder(true);
    await run(async () => {
      const { id } = (await unwrap(
        rpc.createSkillDefinition({
          headers: headers(),
          input,
          fields: ["id"],
        }),
      )) as { id: string };
      next = [
        ...list.slice(0, position),
        { ...input, id },
        ...list.slice(position),
      ];
    });
    setSavingOrder(false);
    if (next) await saveOrder(next);
  }

  function dragOver(event: React.DragEvent, index: number) {
    const from = list.findIndex((skill) => skill.id === dragging);
    if (from < 0 || from === index) return;
    // Waiting for the row's middle keeps rows of unequal height from swapping
    // back and forth under a still pointer.
    const row = event.currentTarget.getBoundingClientRect();
    const middle = row.top + row.height / 2;
    if (from < index ? event.clientY > middle : event.clientY < middle)
      setOrder(moved(from, index).map((skill) => skill.id));
  }

  const exportSelected = () =>
    run(async () => {
      const { json } = await transfer<{ json: string }>("export_skills", {
        keys: selected.map((skill) => skill.key),
      });
      download(json);
      setNotice(`Exported ${plural(selected.length, "skill")}.`);
    });

  const deleteSelected = () =>
    run(async () => {
      setConfirmBulkDelete(false);
      await Promise.all(
        selected.map((skill) =>
          unwrap(
            rpc.destroySkillDefinition({
              headers: headers(),
              identity: skill.id,
            }),
          ),
        ),
      );
      setChosen(new Set());
      setNotice(`Deleted ${plural(selected.length, "skill")}.`);
    });

  const importSkills = (json: string, keys: string[]) =>
    run(async () => {
      const result = await transfer<ImportResult>("import_skills", {
        json,
        overwrite: keys,
      });
      setPreview(null);
      setNotice(`Import complete: ${importSummary(result)}.`);
    });

  // Existing skills are only replaced after the user chooses to overwrite them.
  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setNotice("");
    try {
      const json = await file.text();
      const { skills } = await transfer<{ skills: ImportPreview["skills"] }>(
        "inspect_skill_import",
        { json },
      );
      if (skills.some((skill) => skill.exists)) {
        setOverwrite(new Set());
        setPreview({ json, fileName: file.name, skills });
      } else {
        await importSkills(json, []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the file.");
    }
  }

  if (skillId) {
    const skill = skills.data?.find(({ id }) => id === skillId);
    if (skill)
      return (
        <SkillEditor
          key={skill.id}
          draft={toDraft(skill)}
          refresh={refresh}
          onClose={() => navigate(skillsPath)}
        />
      );
    return (
      <section
        id="skill-unavailable"
        className="panel settings-note"
        aria-label="Skill"
      >
        {skills.isPending ? (
          <p role="status">Loading skill…</p>
        ) : skills.data ? (
          <p>This skill doesn't exist. It may have been deleted.</p>
        ) : (
          <div role="alert">
            <p>Could not load the skill.</p>
            <button type="button" onClick={() => void skills.refetch()}>
              Retry
            </button>
          </div>
        )}
        <a
          className="plans-back"
          href={skillsPath}
          onClick={(event) => followLink(event)}
        >
          ← All skills
        </a>
      </section>
    );
  }

  if (adding)
    return (
      <SkillEditor
        draft={adding}
        refresh={refresh}
        onClose={() => setAdding(null)}
      />
    );

  const conflicts = preview?.skills.filter((skill) => skill.exists) ?? [];
  const additions = preview?.skills.filter((skill) => !skill.exists) ?? [];

  return (
    <section
      id="skill-settings"
      className="panel settings-note"
      aria-label="Skills"
    >
      <div className="skill-settings-heading">
        <h2 id="skill-count">
          {skills.data ? (
            <RowCount
              shown={shown.length}
              total={list.length}
              filtering={!!query}
              noun="skill"
            />
          ) : (
            <span className="muted">Skills</span>
          )}{" "}
          <HelpTip
            id="skills-help"
            label="About skills"
            text="Select a skill to edit."
          />
        </h2>
        <div className="skill-row-actions">
          <input
            ref={fileInput}
            id="import-skills-file"
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(event) => {
              void chooseFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <button
            id="import-skills"
            type="button"
            className="secondary"
            onClick={() => fileInput.current?.click()}
          >
            Import…
          </button>
          <button
            id="add-skill"
            type="button"
            onClick={() =>
              setAdding({
                key: "",
                label: "",
                description: "",
                skill: "",
                template: "",
                requires: [],
                branchNot: "",
                needsToken: false,
                samplePrompts: [],
                harnesses: [],
                enabled: true,
                position: list.length,
                fields: [],
              })
            }
          >
            + Add
          </button>
        </div>
      </div>
      {error && (
        <p className="agent-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="skill-notice" role="status">
          {notice}
        </p>
      )}
      {preview && (
        <section
          id="skill-import"
          className="skill-import"
          aria-labelledby="skill-import-title"
        >
          <h3 id="skill-import-title">Import {preview.fileName}</h3>
          <p>
            {conflicts.length === 1
              ? "1 skill in this file already exists."
              : `${conflicts.length} skills in this file already exist.`}{" "}
            Choose which to overwrite; the rest stay as they are.
          </p>
          <ul className="skill-import-list">
            {conflicts.map((skill) => (
              <li key={skill.key}>
                <label className="agent-yolo-toggle">
                  <input
                    type="checkbox"
                    checked={overwrite.has(skill.key)}
                    onChange={(event) =>
                      setOverwrite((current) => {
                        const next = new Set(current);
                        if (event.target.checked) next.add(skill.key);
                        else next.delete(skill.key);
                        return next;
                      })
                    }
                  />{" "}
                  Overwrite <strong>{skill.label}</strong>{" "}
                  <code>{skill.key}</code>
                </label>
              </li>
            ))}
          </ul>
          {additions.length > 0 && (
            <p className="muted">
              Also adds {plural(additions.length, "new skill")}:{" "}
              {additions.map((skill) => skill.label).join(", ")}.
            </p>
          )}
          <div className="skill-row-actions">
            <button
              id="confirm-skill-import"
              type="button"
              onClick={() => void importSkills(preview.json, [...overwrite])}
            >
              Import
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setPreview(null)}
            >
              Cancel
            </button>
          </div>
        </section>
      )}
      {skills.isPending ? (
        <p role="status">Loading skills…</p>
      ) : skills.isError ? (
        <div role="alert">
          <p>Could not load skills.</p>
          <button type="button" onClick={() => void skills.refetch()}>
            Retry
          </button>
        </div>
      ) : list.length === 0 ? (
        <p className="muted">
          No skills yet. Add one, or import a skills file exported from another
          instance of the application.
        </p>
      ) : (
        <>
          <div className="skill-filter">
            <input
              id="skill-filter"
              type="search"
              placeholder="Filter by name, key, command or description"
              aria-label="Filter by name, key, command or description"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
          </div>
          <div className="skill-toolbar">
            <input
              type="checkbox"
              aria-label="Select every skill shown"
              checked={allShownSelected}
              disabled={shown.length === 0}
              onChange={(event) =>
                toggle(
                  shown.map((skill) => skill.key),
                  event.target.checked,
                )
              }
            />
            <button
              id="undo-skill-reorder"
              type="button"
              className="secondary"
              title={
                lastMove
                  ? `Move ${lastMove.label} back to where it was`
                  : "No reorder to undo"
              }
              disabled={!lastMove || !canReorder}
              onClick={undoReorder}
            >
              Undo reorder
            </button>
            <button
              id="export-skills"
              type="button"
              className="secondary"
              disabled={selected.length === 0}
              onClick={() => void exportSelected()}
            >
              Export{selectedCount}
            </button>
            {confirmBulkDelete ? (
              <>
                <button
                  id="confirm-delete-skills"
                  type="button"
                  className="danger"
                  onClick={() => void deleteSelected()}
                >
                  Delete {plural(selected.length, "skill")}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setConfirmBulkDelete(false)}
                >
                  Keep
                </button>
              </>
            ) : (
              <button
                id="delete-skills"
                type="button"
                className="secondary"
                disabled={selected.length === 0}
                onClick={() => setConfirmBulkDelete(true)}
              >
                Delete{selectedCount}
              </button>
            )}
          </div>
          {shown.length === 0 ? (
            <p className="muted">No skills match “{filter.trim()}”.</p>
          ) : (
            <ul
              id="skill-list"
              className="skill-list"
              // On the list, so dropping in the gap between rows counts too.
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }}
              onDrop={(event) => {
                if (!dragging) return;
                event.preventDefault();
                drop();
              }}
            >
              {shown.map((skill) => {
                const index = list.indexOf(skill);
                return (
                  <li
                    key={skill.id}
                    id={`skill-${skill.key}`}
                    className={skill.enabled ? "" : "skill-disabled"}
                    data-dragging={dragging === skill.id || undefined}
                    draggable={canReorder && list.length > 1}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", skill.label);
                      setDragging(skill.id);
                    }}
                    onDragOver={(event) => dragOver(event, index)}
                    // Still dragging here means it was dropped outside the
                    // list or cancelled with Escape.
                    onDragEnd={() => {
                      if (!dragging) return;
                      setDragging(null);
                      setOrder(null);
                    }}
                    // Clicks on the row's own controls do their own thing.
                    onClick={(event) => {
                      if (
                        !(event.target as Element).closest(
                          "button, input, label",
                        )
                      )
                        editSkill(skill);
                    }}
                  >
                    <div className="skill-summary">
                      <span
                        className="skill-grip hero-bars-2"
                        title={
                          query
                            ? "Clear the filter to reorder"
                            : "Drag to reorder"
                        }
                        aria-hidden="true"
                      />
                      <input
                        type="checkbox"
                        aria-label={`Select ${skill.label}`}
                        checked={chosen.has(skill.key)}
                        onChange={(event) =>
                          toggle([skill.key], event.target.checked)
                        }
                      />
                      {/* Opens the row from the keyboard; looks like text. */}
                      <button
                        id={`edit-skill-${skill.key}`}
                        type="button"
                        className="row-name"
                        aria-label={`Edit ${skill.label}`}
                        onClick={() => editSkill(skill)}
                      >
                        {skill.label}
                      </button>
                      <code>{skill.skill ? `$${skill.skill}` : "Prompt"}</code>
                      <small className="muted">
                        {skill.fields.length === 1
                          ? "1 field"
                          : `${skill.fields.length} fields`}
                        {skill.enabled ? "" : " · Disabled"}
                      </small>
                    </div>
                    <div className="skill-row-actions">
                      <label className="agent-yolo-toggle">
                        <input
                          type="checkbox"
                          checked={skill.enabled}
                          aria-label={`Enable ${skill.label}`}
                          onChange={(event) =>
                            void run(() =>
                              unwrap(
                                rpc.updateSkillDefinition({
                                  headers: headers(),
                                  identity: skill.id,
                                  input: { enabled: event.target.checked },
                                  fields: ["id"],
                                }),
                              ),
                            )
                          }
                        />{" "}
                        Enabled
                      </label>
                      <IconButton
                        id={`move-skill-up-${skill.id}`}
                        icon="hero-arrow-up"
                        label={`Move ${skill.label} up`}
                        tooltip="Move up"
                        disabled={index === 0 || !canReorder}
                        onClick={() =>
                          void reorder(skill, moved(index, index - 1))
                        }
                      />
                      <IconButton
                        id={`move-skill-down-${skill.id}`}
                        icon="hero-arrow-down"
                        label={`Move ${skill.label} down`}
                        tooltip="Move down"
                        disabled={index === list.length - 1 || !canReorder}
                        onClick={() =>
                          void reorder(skill, moved(index, index + 1))
                        }
                      />
                      <IconButton
                        id={`duplicate-skill-${skill.id}`}
                        icon="hero-square-2-stack"
                        label={`Duplicate ${skill.label}`}
                        tooltip="Create a copy of this skill"
                        disabled={savingOrder}
                        onClick={() => void duplicate(skill)}
                      />
                      {confirmDelete === skill.id ? (
                        <>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => {
                              setConfirmDelete(null);
                              void run(() =>
                                unwrap(
                                  rpc.destroySkillDefinition({
                                    headers: headers(),
                                    identity: skill.id,
                                  }),
                                ),
                              );
                            }}
                          >
                            Delete {skill.label}
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => setConfirmDelete(null)}
                          >
                            Keep
                          </button>
                        </>
                      ) : (
                        <IconButton
                          id={`delete-skill-${skill.id}`}
                          icon="hero-trash"
                          danger
                          label={`Delete ${skill.label}`}
                          onClick={() => setConfirmDelete(skill.id)}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <TableRange
            table={{
              start: shown.length ? 1 : 0,
              end: shown.length,
              count: shown.length,
            }}
          />
        </>
      )}
    </section>
  );
}

// The skill's name heads its editor and is edited in place, like a document's
// title. Like every other setting here, a new name is stored only by Save.
function SkillName({
  id,
  name,
  onChange,
}: {
  id: string;
  name: string;
  onChange: (name: string) => void;
}) {
  // The name to go back to on Escape or when left blank.
  const previous = useRef(name);
  return (
    <div className="skill-editor-title">
      <h2>
        <input
          id={`${id}-label`}
          className="document-title"
          type="text"
          form={id}
          required
          aria-label="Skill name"
          placeholder="New skill name"
          autoComplete="off"
          maxLength={80}
          value={name}
          autoFocus={name === ""}
          onFocus={() => {
            previous.current = name;
          }}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => {
            if (name.trim() === "" && previous.current)
              onChange(previous.current);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            // Enter would otherwise save the skill and close the editor.
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === "Escape" && previous.current) {
              event.preventDefault();
              event.stopPropagation();
              onChange(previous.current);
            }
          }}
        />
      </h2>
    </div>
  );
}

function SkillEditor({
  draft: initial,
  refresh,
  onClose,
}: {
  draft: Draft;
  refresh: () => Promise<void>;
  onClose: () => void;
}) {
  const section = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState(initial);
  // The draft as opened; a refetch changes the prop.
  const [opened] = useState(initial);
  const [leaving, setLeaving] = useState(false);
  // A new skill's key follows its name until the key is edited by hand.
  const [keyEdited, setKeyEdited] = useState(
    Boolean(initial.id || initial.key),
  );
  const harnesses = useHarnesses();
  // Harnesses that run skills; a skill may run on any of them.
  const skillHarnesses = (harnesses.data ?? []).filter(
    (h) => h.capabilities.skills,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const setField = (index: number, changes: Partial<FieldDraft>) =>
    set(
      "fields",
      draft.fields.map((field, i) =>
        i === index ? { ...field, ...changes } : field,
      ),
    );
  const moveField = (index: number, offset: number) => {
    const fields = [...draft.fields];
    const [field] = fields.splice(index, 1);
    fields.splice(index + offset, 0, field);
    set("fields", fields);
  };
  const checkboxes = draft.fields.filter((field) => field.kind === "boolean");
  const id = draft.id ? `skill-editor-${draft.key}` : "skill-editor-new";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const input = toInput(draft);
      await unwrap(
        draft.id
          ? rpc.updateSkillDefinition({
              headers: headers(),
              identity: draft.id,
              input,
              fields: ["id"],
            })
          : rpc.createSkillDefinition({
              headers: headers(),
              input,
              fields: ["id"],
            }),
      );
      await refresh();
      // Closing goes to the list, so don't if the user has since left this tab.
      if (section.current?.offsetParent) onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the skill.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      ref={section}
      className="panel settings-note"
      aria-label={draft.label.trim() || "New skill"}
    >
      <div className="sticky-heading">
        <a
          id={`${id}-all-skills`}
          className="plans-back"
          href={skillsPath}
          onClick={(event) => {
            if (modifiedClick(event)) return;
            event.preventDefault();
            if (JSON.stringify(draft) !== JSON.stringify(opened))
              setLeaving(true);
            else onClose();
          }}
        >
          ← All skills
        </a>
        <SkillName
          id={id}
          name={draft.label}
          onChange={(label) =>
            setDraft((previous) => ({
              ...previous,
              label,
              key: keyEdited ? previous.key : keyFromName(label),
            }))
          }
        />
      </div>
      {leaving && (
        <PlanDialog
          id="discard-skill-edit"
          title="Discard unsaved changes?"
          submitLabel="Discard changes"
          busyLabel="Discard changes"
          busy={false}
          ready
          danger
          onSubmit={onClose}
          onClose={() => setLeaving(false)}
        >
          <p>Your changes to this skill aren't saved.</p>
        </PlanDialog>
      )}
      <form id={id} className="agent-form skill-editor" onSubmit={save}>
        <label className="agent-yolo-toggle" htmlFor={`${id}-enabled`}>
          <input
            id={`${id}-enabled`}
            type="checkbox"
            disabled={saving}
            checked={draft.enabled}
            onChange={(e) => set("enabled", e.target.checked)}
          />{" "}
          Enabled
        </label>
        <fieldset disabled={saving} className="skill-editor-grid">
          <label htmlFor={`${id}-key`}>
            Key
            <input
              id={`${id}-key`}
              required
              pattern="[a-z][a-z0-9_\-]{0,39}"
              value={draft.key}
              onChange={(e) => {
                setKeyEdited(true);
                set("key", e.target.value);
              }}
              placeholder="review_pr"
            />
            <small>
              Filled in from the name. Names this skill's model settings and
              matches it on import. Lowercase letters, digits, dashes and
              underscores; starts with a letter.
            </small>
          </label>
          <label htmlFor={`${id}-skill`}>
            Skill command (Optional)
            <input
              id={`${id}-skill`}
              value={draft.skill}
              onChange={(e) => set("skill", e.target.value)}
              placeholder="my-plugin:review-pr"
            />
            <small>
              {skillHarnesses
                .map((h) => `${h.label} receives ${h.skillPrefix}command`)
                .join("; ")}
              . Leave it empty to send only the template, as a prompt.
            </small>
          </label>
          <fieldset id={`${id}-harnesses`} className="skill-harnesses">
            <legend>Runs on</legend>
            {skillHarnesses.map((h) => (
              <label key={h.key} htmlFor={`skill-harness-${h.key}`}>
                <input
                  id={`skill-harness-${h.key}`}
                  type="checkbox"
                  checked={draft.harnesses.includes(h.key)}
                  onChange={(e) =>
                    set(
                      "harnesses",
                      e.target.checked
                        ? [...draft.harnesses, h.key]
                        : draft.harnesses.filter((key) => key !== h.key),
                    )
                  }
                />{" "}
                <HarnessName harness={h} />
              </label>
            ))}
            <small>
              With none ticked, it runs on every harness that runs skills. Each
              harness finds the skill in its own skill folders.
            </small>
          </fieldset>
        </fieldset>
        <fieldset disabled={saving}>
          <legend>Requirements</legend>
          <div className="agent-review-mode">
            {(
              [
                ["git", "A Git repository"],
                ["pr", "A PR for the checkout's branch"],
                ["ticket", "A reserved ticket"],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="checkbox"
                  checked={draft.requires.includes(value)}
                  onChange={(e) =>
                    set(
                      "requires",
                      e.target.checked
                        ? [...draft.requires, value]
                        : draft.requires.filter((r) => r !== value),
                    )
                  }
                />{" "}
                {label}
              </label>
            ))}
          </div>
          <div className="agent-review-mode">
            <label htmlFor={`${id}-needs-token`}>
              <input
                id={`${id}-needs-token`}
                type="checkbox"
                checked={draft.needsToken}
                aria-describedby={`${id}-needs-token-help`}
                onChange={(e) => set("needsToken", e.target.checked)}
              />{" "}
              Agent access token
            </label>
          </div>
          <small id={`${id}-needs-token-help`} className="muted">
            Gives the skill a token from Settings → API Keys, chosen by name in
            the launch form. The form warns when there's no usable token, but
            the skill can still start. See the{" "}
            <a
              href="/guide/letting-a-coordinator-read-a-plan"
              target="_blank"
              rel="noreferrer"
            >
              user guide
            </a>{" "}
            for more information.
          </small>
          <label className="skill-branch-not" htmlFor={`${id}-branch-not`}>
            Not on branches <small>Optional, comma-separated</small>
            <input
              id={`${id}-branch-not`}
              value={draft.branchNot}
              placeholder="main"
              onChange={(e) => set("branchNot", e.target.value)}
            />
          </label>
        </fieldset>
        <label htmlFor={`${id}-description`}>
          Description <small>Optional; shown above the form</small>
          <textarea
            id={`${id}-description`}
            rows={2}
            maxLength={2000}
            value={draft.description}
            disabled={saving}
            onChange={(e) => set("description", e.target.value)}
          />
        </label>

        <fieldset disabled={saving}>
          <legend>Fields</legend>
          {draft.fields.length === 0 && (
            <p className="muted">
              No fields. The skill starts with only its template and the
              optional additional instructions.
            </p>
          )}
          {draft.fields.map((field, index) => {
            const fid = `${id}-field-${index}`;
            const choices =
              field.kind === "select" || field.kind === "multiselect";
            return (
              <fieldset key={index} id={fid} className="skill-field-editor">
                <legend>
                  {field.label || field.name}{" "}
                  <span className="skill-field-type">
                    Type: <strong>{fieldTypeLabel(field)}</strong>
                  </span>
                </legend>
                <div className="skill-editor-grid">
                  <label htmlFor={`${fid}-label`}>
                    Label
                    <input
                      id={`${fid}-label`}
                      required
                      value={field.label}
                      onChange={(e) =>
                        setField(index, { label: e.target.value })
                      }
                    />
                  </label>
                  <label htmlFor={`${fid}-name`}>
                    <span>
                      Placeholder name{" "}
                      <span
                        className="field-help"
                        tabIndex={0}
                        role="img"
                        aria-label={placeholderNameRule}
                        title={placeholderNameRule}
                      >
                        ?
                      </span>
                    </span>
                    <input
                      id={`${fid}-name`}
                      required
                      pattern="[a-z][a-z0-9_\-]{0,39}"
                      title={placeholderNameRule}
                      value={field.name}
                      onChange={(e) =>
                        setField(index, { name: e.target.value })
                      }
                    />
                    <small>
                      Use it in the template as {`{{${field.name}}}`}.
                    </small>
                  </label>
                  <label htmlFor={`${fid}-kind`}>
                    Type
                    <select
                      id={`${fid}-kind`}
                      value={fieldType(field)}
                      onChange={(e) => {
                        const type = e.target.value;
                        setField(
                          index,
                          type === PLAN_TYPE
                            ? { kind: "select", optionsFrom: "plans" }
                            : {
                                kind: type as SkillFieldKind,
                                optionsFrom:
                                  field.optionsFrom === "plans"
                                    ? ""
                                    : field.optionsFrom,
                              },
                        );
                      }}
                    >
                      {fieldTypes.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {field.kind !== "boolean" && (
                    <label
                      className="agent-yolo-toggle"
                      htmlFor={`${fid}-required`}
                    >
                      <input
                        id={`${fid}-required`}
                        type="checkbox"
                        checked={field.required}
                        onChange={(e) =>
                          setField(index, { required: e.target.checked })
                        }
                      />{" "}
                      Required
                    </label>
                  )}
                </div>
                {fieldType(field) === PLAN_TYPE && (
                  <small className="muted">
                    Lists the active plans by name each time the form opens. The
                    template gets the plan's ID.
                  </small>
                )}
                {choices && fieldType(field) !== PLAN_TYPE && (
                  <label htmlFor={`${fid}-options-from`}>
                    Options from
                    <select
                      id={`${fid}-options-from`}
                      value={field.optionsFrom}
                      onChange={(e) =>
                        setField(index, {
                          optionsFrom: e.target.value as SkillOptionSource | "",
                        })
                      }
                    >
                      <option value="">A fixed list</option>
                      {Object.entries(optionSources)
                        // One plan has its own type.
                        .filter(
                          ([value]) =>
                            value !== "plans" || field.kind === "multiselect",
                        )
                        .map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                    </select>
                    {field.optionsFrom && (
                      <small>
                        {field.optionsFrom === "plans"
                          ? "Lists the active plans by name each time the form opens. The template gets their IDs."
                          : "Read from the checkout each time the form opens, newest first."}
                      </small>
                    )}
                  </label>
                )}
                {choices && !field.optionsFrom && (
                  <label htmlFor={`${fid}-options`}>
                    Options
                    <textarea
                      id={`${fid}-options`}
                      required
                      rows={4}
                      value={field.options}
                      placeholder={"value | Label\nother-value | Other label"}
                      onChange={(e) =>
                        setField(index, { options: e.target.value })
                      }
                    />
                    <small>
                      One per line. The value goes to the skill; the label is
                      shown.
                    </small>
                  </label>
                )}
                {field.kind === "pattern" && (
                  <label htmlFor={`${fid}-pattern`}>
                    Regular expression
                    <input
                      id={`${fid}-pattern`}
                      required
                      value={field.pattern}
                      placeholder="[A-Z]+-[0-9]+"
                      onChange={(e) =>
                        setField(index, { pattern: e.target.value })
                      }
                    />
                    <small>The whole value must match.</small>
                  </label>
                )}
                <div className="skill-editor-grid">
                  {field.kind === "integer" && (
                    <>
                      <div className="number-stepper-field">
                        <label htmlFor={`${fid}-min`}>Minimum</label>
                        <NumberStepper
                          id={`${fid}-min`}
                          stepLabel="minimum"
                          step={1}
                          value={field.min}
                          onChange={(e) =>
                            setField(index, { min: e.target.value })
                          }
                        />
                      </div>
                      <div className="number-stepper-field">
                        <label htmlFor={`${fid}-max`}>Maximum</label>
                        <NumberStepper
                          id={`${fid}-max`}
                          stepLabel="maximum"
                          step={1}
                          value={field.max}
                          onChange={(e) =>
                            setField(index, { max: e.target.value })
                          }
                        />
                      </div>
                    </>
                  )}
                  {(field.kind === "text" || field.kind === "pattern") && (
                    <label
                      className="agent-yolo-toggle"
                      htmlFor={`${fid}-multiline`}
                    >
                      <input
                        id={`${fid}-multiline`}
                        type="checkbox"
                        checked={field.multiline}
                        onChange={(e) =>
                          setField(index, { multiline: e.target.checked })
                        }
                      />{" "}
                      Multiple lines
                    </label>
                  )}
                  {field.kind === "boolean" ? (
                    <label
                      className="agent-yolo-toggle"
                      htmlFor={`${fid}-default`}
                    >
                      <input
                        id={`${fid}-default`}
                        type="checkbox"
                        checked={field.default === "true"}
                        onChange={(e) =>
                          setField(index, {
                            default: e.target.checked ? "true" : "",
                          })
                        }
                      />{" "}
                      Checked by default
                    </label>
                  ) : (
                    <label htmlFor={`${fid}-default`}>
                      Default <small>Optional</small>
                      <input
                        id={`${fid}-default`}
                        value={field.default}
                        placeholder={
                          field.optionsFrom === "plans"
                            ? "A plan's ID"
                            : field.optionsFrom === "releases"
                              ? "{{release.latest.tag}}"
                              : choices
                                ? "value other-value"
                                : "{{ticket.identifier}}"
                        }
                        onChange={(e) =>
                          setField(index, { default: e.target.value })
                        }
                      />
                    </label>
                  )}
                  <label htmlFor={`${fid}-show-if`}>
                    Show
                    <select
                      id={`${fid}-show-if`}
                      value={field.showIf}
                      onChange={(e) =>
                        setField(index, { showIf: e.target.value })
                      }
                    >
                      <option value="">Always</option>
                      {checkboxes
                        .filter((other) => other.name !== field.name)
                        .flatMap((other) => [
                          <option key={other.name} value={other.name}>
                            When {other.label} is checked
                          </option>,
                          <option
                            key={`!${other.name}`}
                            value={`!${other.name}`}
                          >
                            When {other.label} is unchecked
                          </option>,
                        ])}
                    </select>
                  </label>
                  {field.kind !== "boolean" && (
                    <label htmlFor={`${fid}-placeholder`}>
                      Hint text <small>Optional</small>
                      <input
                        id={`${fid}-placeholder`}
                        value={field.placeholder}
                        onChange={(e) =>
                          setField(index, { placeholder: e.target.value })
                        }
                      />
                    </label>
                  )}
                </div>
                <label htmlFor={`${fid}-help`}>
                  Help <small>Optional</small>
                  <input
                    id={`${fid}-help`}
                    value={field.help}
                    onChange={(e) => setField(index, { help: e.target.value })}
                  />
                </label>
                <div className="skill-row-actions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={index === 0}
                    aria-label={`Move ${field.label} up`}
                    onClick={() => moveField(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={index === draft.fields.length - 1}
                    aria-label={`Move ${field.label} down`}
                    onClick={() => moveField(index, 1)}
                  >
                    ↓
                  </button>
                  <IconButton
                    icon="hero-trash"
                    danger
                    label={`Remove ${field.label || "field"}`}
                    onClick={() =>
                      set(
                        "fields",
                        draft.fields.filter((_, i) => i !== index),
                      )
                    }
                  />
                </div>
              </fieldset>
            );
          })}
          <button
            id={`${id}-add-field`}
            type="button"
            aria-label="Add field"
            onClick={() =>
              set("fields", [...draft.fields, blankField(draft.fields.length)])
            }
          >
            + Add
          </button>
        </fieldset>

        <label htmlFor={`${id}-template`}>
          {draft.skill.trim() ? "Arguments template" : "Prompt template"}
          <textarea
            id={`${id}-template`}
            rows={4}
            maxLength={10000}
            value={draft.template}
            disabled={saving}
            className="skill-template"
            spellCheck={false}
            onChange={(e) => set("template", e.target.value)}
          />
          <small>
            {draft.skill.trim()
              ? "Sent after the skill command."
              : "Sent as the prompt, since there is no skill command."}{" "}
            {"{{name}}"} inserts a value, {"{{name|filter}}"} transforms it
            first ({templateFilters}; chain them as{" "}
            {"{{release.latest.tag|bump_patch}}"}), and {"{{#name}}…{{/name}}"}{" "}
            or {"{{^name}}…{{/name}}"} keep text only when a value is set or
            not. Field defaults can use workspace values and filters too.
          </small>
          <small>
            Fields:{" "}
            {draft.fields.map((field) => `{{${field.name}}}`).join(" ") ||
              "none"}
          </small>
          <dl className="skill-values">
            {workspaceValues.map(([name, description]) => (
              <React.Fragment key={name}>
                <dt>
                  <code>{`{{${name}}}`}</code>
                </dt>
                <dd>{description}</dd>
              </React.Fragment>
            ))}
          </dl>
        </label>

        <fieldset disabled={saving}>
          <legend>Sample prompts</legend>
          <SamplePromptsEditor
            id={id}
            prompts={draft.samplePrompts}
            onChange={(prompts) => set("samplePrompts", prompts)}
          />
        </fieldset>

        <footer className="agent-footer">
          {error && (
            <p className="agent-error agent-launch-error" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" aria-busy={saving} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </footer>
      </form>
    </section>
  );
}
