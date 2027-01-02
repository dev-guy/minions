import { NumberStepper } from "./number_stepper";
import React, { useEffect, useRef, useState } from "react";
import { IconButton } from "./icon_button";
import { useTopBarPopup } from "./top_bar_popups";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { format, formatDistanceStrict, isToday } from "date-fns";
import { formatTime, formatWeekdayTime } from "./dates";
import { headers, rpc, unwrap } from "./api";
import { dashboardActor } from "./dashboard_actor";
import { TABLE_PAGE_SIZE, useInfiniteTable } from "./infinite_table";
import {
  TableEdge,
  TableLoadState,
  TableRange,
  TableWindowScroll,
} from "./table_window";

type Reminder = { id: string; message: string; dueAt: string };
type Unit = "minutes" | "hours" | "days";

const remindersKey = ["reminders", dashboardActor] as const;
const FIELDS = ["id", "message", "dueAt"] as const;
const UNIT_MS: Record<Unit, number> = {
  minutes: 60_000,
  hours: 3_600_000,
  days: 86_400_000,
};
// setTimeout fires immediately for delays beyond a signed 32-bit integer.
const MAX_TIMEOUT = 2 ** 31 - 1;

const fromNow = (amount: number, unit: Unit) =>
  new Date(Date.now() + amount * UNIT_MS[unit]);
const localInput = (date: Date) => format(date, "yyyy-MM-dd'T'HH:mm");
const when = (value: string) =>
  isToday(new Date(value)) ? formatTime(value) : formatWeekdayTime(value);
const SOON_MS = 10 * 60_000;

function useReminderSchedule() {
  return useQuery({
    queryKey: [...remindersKey, "schedule"],
    queryFn: async ({ signal }) => {
      const now = Date.now();
      const dueAt = new Date(now).toISOString();
      const soonAt = new Date(now + SOON_MS).toISOString();
      const config = {
        headers: headers(),
        fetchOptions: { signal },
        fields: [...FIELDS],
        page: { limit: 1, count: true },
      };
      const [due, future, later] = await Promise.all([
        unwrap(
          rpc.listReminderPage({
            ...config,
            filter: { dueAt: { lessThanOrEqual: dueAt } },
          }),
        ),
        unwrap(
          rpc.listReminderPage({
            ...config,
            filter: { dueAt: { greaterThan: dueAt } },
          }),
        ),
        unwrap(
          rpc.listReminderPage({
            ...config,
            filter: { dueAt: { greaterThan: soonAt } },
          }),
        ),
      ]);
      const dueCount = due.count ?? 0;
      const futureCount = future.count ?? 0;
      const next = future.results[0];
      return {
        due: due.results[0],
        dueCount,
        total: dueCount + futureCount,
        soon: Math.max(0, futureCount - (later.count ?? 0)),
        next,
        wakeAt: Math.min(
          next ? Date.parse(next.dueAt) : Infinity,
          later.results[0]
            ? Date.parse(later.results[0].dueAt) - SOON_MS
            : Infinity,
        ),
      };
    },
    refetchInterval: 30_000,
    staleTime: 0,
  });
}

function refreshReminders(cache: QueryClient) {
  return cache.invalidateQueries({ queryKey: remindersKey });
}

function loadReminderRows(offset: number, signal: AbortSignal) {
  return unwrap(
    rpc.listReminderPage({
      headers: headers(),
      fetchOptions: { signal },
      fields: [...FIELDS],
      page: { offset, limit: TABLE_PAGE_SIZE, count: true },
    }),
  );
}

function DurationInput({
  id,
  amount,
  unit,
  onAmount,
  onUnit,
  label,
}: {
  id: string;
  amount: string;
  unit: Unit;
  onAmount: (amount: string) => void;
  onUnit: (unit: Unit) => void;
  label: string;
}) {
  return (
    <span className="reminder-duration">
      <NumberStepper
        id={id}
        stepLabel={`${label} amount`}
        min={1}
        max={9999}
        step={1}
        required
        aria-label={`${label} amount`}
        value={amount}
        onChange={(event) => onAmount(event.target.value)}
      />
      <select
        id={`${id}-unit`}
        aria-label={`${label} unit`}
        value={unit}
        onChange={(event) => onUnit(event.target.value as Unit)}
      >
        <option value="minutes">minutes</option>
        <option value="hours">hours</option>
        <option value="days">days</option>
      </select>
    </span>
  );
}

// Shows the earliest due reminder in a modal until it is dismissed or snoozed.
export function ReminderAlerts() {
  const schedule = useReminderSchedule();
  const wakeAt = schedule.data?.wakeAt ?? Infinity;
  useEffect(() => {
    if (!Number.isFinite(wakeAt)) return;
    const delay = Math.max(0, wakeAt - Date.now());
    if (delay > MAX_TIMEOUT) return; // The polling read re-arms the timer.
    const timer = setTimeout(() => void schedule.refetch(), delay);
    return () => clearTimeout(timer);
  }, [wakeAt, schedule.refetch, schedule.dataUpdatedAt]);
  const due = schedule.data?.due;
  return due ? (
    <ReminderAlert
      key={due.id}
      reminder={due}
      waiting={schedule.data!.dueCount - 1}
    />
  ) : null;
}

function ReminderAlert({
  reminder,
  waiting,
}: {
  reminder: Reminder;
  waiting: number;
}) {
  const cache = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState("5");
  const [unit, setUnit] = useState<Unit>("minutes");
  const [error, setError] = useState("");
  useEffect(() => {
    const current = dialog.current;
    if (!current?.open) current?.showModal();
    return () => current?.close();
  }, []);
  const settled = () => refreshReminders(cache);
  const dismiss = useMutation({
    mutationFn: () =>
      unwrap(
        rpc.dismissReminder({ headers: headers(), identity: reminder.id }),
      ),
    onError: (e) => setError(e.message || "Could not dismiss the reminder"),
    onSettled: settled,
  });
  const snooze = useMutation({
    mutationFn: (dueAt: string) =>
      unwrap(
        rpc.snoozeReminder({
          headers: headers(),
          identity: reminder.id,
          input: { dueAt },
          fields: [...FIELDS],
        }),
      ),
    onError: (e) => setError(e.message || "Could not snooze the reminder"),
    onSettled: settled,
  });
  const busy = dismiss.isPending || snooze.isPending;
  return (
    <dialog
      ref={dialog}
      id="reminder-alert"
      className="reminder-alert"
      aria-labelledby="reminder-alert-title"
      aria-describedby="reminder-alert-message"
      // A reminder stays until it is dismissed or snoozed.
      onCancel={(event) => event.preventDefault()}
    >
      <div className="reminder-alert-icon" aria-hidden="true">
        <BellIcon />
      </div>
      <h2 id="reminder-alert-title">Reminder</h2>
      <p id="reminder-alert-message" className="reminder-alert-message">
        {reminder.message}
      </p>
      <p className="muted reminder-alert-due">
        Due {when(reminder.dueAt)}
        {waiting > 0 && ` · ${waiting} more waiting`}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <form
        id="reminder-snooze-form"
        className="reminder-snooze"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          snooze.mutate(fromNow(Number(amount), unit).toISOString());
        }}
      >
        <DurationInput
          id="reminder-snooze-amount"
          label="Snooze"
          amount={amount}
          unit={unit}
          onAmount={setAmount}
          onUnit={setUnit}
        />
        <button
          id="reminder-snooze"
          className="secondary"
          disabled={busy}
          aria-busy={snooze.isPending}
        >
          {snooze.isPending ? "Snoozing…" : "Snooze"}
        </button>
      </form>
      <button
        id="reminder-dismiss"
        type="button"
        className="reminder-dismiss"
        autoFocus
        disabled={busy}
        aria-busy={dismiss.isPending}
        onClick={() => {
          setError("");
          dismiss.mutate();
        }}
      >
        {dismiss.isPending ? "Dismissing…" : "Dismiss"}
      </button>
    </dialog>
  );
}

function BellIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

// The top bar button that opens and closes the reminder list.
export function RemindersButton() {
  const schedule = useReminderSchedule();
  const [open, setOpen] = useState(false);
  useTopBarPopup(
    "reminders",
    open,
    () => setOpen(false),
    "#reminders-dialog, #open-reminders",
  );
  const count = schedule.data?.total ?? 0;
  const soon = schedule.data?.soon ?? 0;
  const next = schedule.data?.due ?? schedule.data?.next;
  const hint = next
    ? `Reminders: ${count} set, ${soon} due in the next 10 minutes, next ${when(next.dueAt)}`
    : "Reminders: add a reminder";
  return (
    <>
      <button
        id="open-reminders"
        type="button"
        className="reminders-button"
        aria-label={hint}
        aria-expanded={open}
        aria-controls={open ? "reminders-dialog" : undefined}
        title="Reminders"
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        <BellIcon />
        {soon > 0 && (
          <span className="reminders-count" aria-hidden="true">
            {soon}
          </span>
        )}
      </button>
      {open && <RemindersDialog close={() => setOpen(false)} />}
    </>
  );
}

function RemindersDialog({ close }: { close: () => void }) {
  const table = useInfiniteTable<
    Reminder,
    Awaited<ReturnType<typeof loadReminderRows>>
  >({
    key: [...remindersKey, "table"],
    loadPage: loadReminderRows,
    interval: 30_000,
  });
  const { rows: reminders, isPending: loading } = table;
  const loadError = !table.data && table.error?.message;
  const cache = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"in" | "at">("in");
  const [amount, setAmount] = useState("5");
  const [unit, setUnit] = useState<Unit>("minutes");
  const [at, setAt] = useState(() => localInput(fromNow(1, "hours")));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const atInput = useRef<HTMLInputElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  // The reminder the form is editing; null when it adds a new one.
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Reminder | null>(null);
  const startEdit = (reminder: Reminder) => {
    setError("");
    setEditing(reminder.id);
    setMessage(reminder.message);
    setMode("at");
    setAt(localInput(new Date(reminder.dueAt)));
    messageInput.current?.focus();
  };
  const stopEdit = () => {
    setError("");
    setEditing(null);
    setMessage("");
  };
  // Opens the browser's calendar; browsers without showPicker just focus.
  const openAtPicker = () => {
    const input = atInput.current;
    if (!input) return;
    input.focus();
    try {
      input.showPicker();
    } catch {
      // Not supported, or the picker is already open.
    }
  };
  // Ticks so each reminder's "in 5 minutes" stays current while open: every
  // second while one is under a minute away, so it counts down in seconds.
  const [now, setNow] = useState(Date.now);
  const soonest = reminders
    .map((reminder) => Date.parse(reminder.dueAt))
    .find((due) => due > now);
  const remaining = soonest === undefined ? Infinity : soonest - now;
  const tick =
    remaining <= 60_000 ? 1_000 : Math.min(15_000, remaining - 60_000);
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), tick);
    return () => window.clearTimeout(timer);
  }, [now, tick]);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );
  // Floats without a backdrop so the page behind stays usable. Opens at the
  // agent inbox's height (set in CSS) and lined up with the bell, pinned by
  // its top-left so the resize grip grows it rightward.
  useEffect(() => {
    const current = dialog.current;
    if (!current) return;
    if (!current.open) current.show();
    const rect = current.getBoundingClientRect();
    const bell = document
      .getElementById("open-reminders")
      ?.getBoundingClientRect();
    setPosition(
      bell
        ? {
            x: Math.max(
              8,
              Math.min(bell.left, window.innerWidth - rect.width - 8),
            ),
            y: rect.top,
          }
        : { x: rect.left, y: rect.top },
    );
    return () => current.close();
  }, []);
  // Drags the window by its heading, kept within the viewport.
  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = dialog.current;
    if (!current || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    const rect = current.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) =>
      setPosition({
        x: Math.min(
          Math.max(e.clientX - offsetX, 0),
          window.innerWidth - rect.width,
        ),
        y: Math.min(Math.max(e.clientY - offsetY, 0), window.innerHeight - 48),
      });
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", stop);
      handle.removeEventListener("pointercancel", stop);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
  };
  const settled = () => refreshReminders(cache);
  const create = useMutation({
    mutationFn: (input: { message: string; dueAt: string }) =>
      unwrap(
        rpc.createReminder({ headers: headers(), input, fields: [...FIELDS] }),
      ),
    onSuccess: () => {
      setMessage("");
    },
    onError: (e) => setError(e.message || "Could not add the reminder"),
    onSettled: settled,
  });
  const edit = useMutation({
    mutationFn: (input: { id: string; message: string; dueAt: string }) =>
      unwrap(
        rpc.editReminder({
          headers: headers(),
          identity: input.id,
          input: { message: input.message, dueAt: input.dueAt },
          fields: [...FIELDS],
        }),
      ),
    onSuccess: () => {
      setEditing(null);
      setMessage("");
    },
    onError: (e) => setError(e.message || "Could not save the reminder"),
    onSettled: settled,
  });
  const saving = create.isPending || edit.isPending;
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(rpc.dismissReminder({ headers: headers(), identity: id })),
    onSuccess: (_, id) => {
      if (editing === id) stopEdit();
    },
    onError: (e) => setError(e.message || "Could not delete the reminder"),
    onSettled: settled,
  });
  return (
    <dialog
      ref={dialog}
      id="reminders-dialog"
      className="reminders-dialog"
      aria-labelledby="reminders-dialog-title"
      style={
        position ? { left: position.x, top: position.y, right: "auto" } : {}
      }
      // A non-modal dialog gets no cancel event, so Escape is handled here.
      // Not onClose: unmounting closes the dialog, and StrictMode unmounts once
      // on mount, which would immediately close it again.
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        close();
      }}
    >
      <div
        className="dialog-heading reminders-dialog-heading"
        onPointerDown={startDrag}
        title="Drag to move"
      >
        <h2 id="reminders-dialog-title">Reminders</h2>
        <button
          type="button"
          id="close-reminders"
          className="close-x"
          aria-label="Close reminders"
          title="Close reminders"
          onClick={close}
        >
          ×
        </button>
      </div>
      <form
        id="reminder-form"
        className="reminder-form"
        onSubmit={(event) => {
          event.preventDefault();
          const due =
            mode === "in" ? fromNow(Number(amount), unit) : new Date(at);
          if (Number.isNaN(due.getTime())) return setError("Choose a time");
          if (due.getTime() <= Date.now())
            return setError("Choose a time in the future");
          setError("");
          const input = { message: message.trim(), dueAt: due.toISOString() };
          if (editing) edit.mutate({ id: editing, ...input });
          else create.mutate(input);
        }}
      >
        <label>
          Message
          <textarea
            ref={messageInput}
            id="reminder-message"
            required
            maxLength={1000}
            autoFocus
            placeholder="What should the application remind you about?"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <fieldset className="reminder-when">
          <legend>When</legend>
          <div className="reminder-mode" role="group" aria-label="Remind me">
            <button
              id="reminder-mode-in"
              type="button"
              aria-pressed={mode === "in"}
              onClick={() => setMode("in")}
            >
              In
            </button>
            <button
              id="reminder-mode-at"
              type="button"
              aria-pressed={mode === "at"}
              onClick={() => setMode("at")}
            >
              At
            </button>
          </div>
          {mode === "in" ? (
            <DurationInput
              id="reminder-in-amount"
              label="Remind me in"
              amount={amount}
              unit={unit}
              onAmount={setAmount}
              onUnit={setUnit}
            />
          ) : (
            <span className="reminder-at">
              <input
                ref={atInput}
                id="reminder-at"
                type="datetime-local"
                required
                aria-label="Remind me at"
                min={localInput(new Date())}
                value={at}
                onChange={(event) => setAt(event.target.value)}
                onClick={openAtPicker}
              />
              <button
                id="reminder-at-picker"
                type="button"
                className="secondary reminder-at-picker"
                aria-label="Choose date and time"
                data-tooltip="Choose date and time"
                onClick={openAtPicker}
              >
                <span
                  className="hero-calendar-days size-5"
                  aria-hidden="true"
                />
              </button>
            </span>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="dialog-footer">
          {editing && (
            <button
              id="cancel-reminder-edit"
              type="button"
              className="secondary"
              onClick={stopEdit}
            >
              Cancel
            </button>
          )}
          <button id="create-reminder" disabled={saving} aria-busy={saving}>
            {editing
              ? edit.isPending
                ? "Saving…"
                : "Save reminder"
              : create.isPending
                ? "Adding…"
                : "+ Add reminder"}
          </button>
        </div>
      </form>
      <section className="reminder-list" aria-labelledby="reminder-list-title">
        <h3 id="reminder-list-title">Upcoming Reminders</h3>
        {(loading || loadError) && (
          <TableLoadState table={table} label="reminders" />
        )}
        <TableWindowScroll
          table={table}
          localScroll
          className="reminder-table-scroll table-window"
        >
          <table id="reminder-table" className="reminder-table">
            <thead>
              <tr>
                <th scope="col">Actions</th>
                <th scope="col">Remind me about</th>
                <th scope="col">When</th>
              </tr>
            </thead>
            <tbody>
              {reminders.length > 0 && (
                <TableEdge table={table} direction="previous" columns={3} />
              )}
              {!loading && !loadError && reminders.length === 0 && (
                <tr>
                  <td colSpan={3} className="muted reminder-table-empty">
                    No upcoming reminders.
                  </td>
                </tr>
              )}
              {reminders.map((reminder) => (
                <tr
                  key={reminder.id}
                  data-table-row={reminder.id}
                  data-table-anchor={reminder.id}
                  id={`reminder-${reminder.id}`}
                  className={[
                    "reminder-row",
                    editing === reminder.id && "reminder-row-editing",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  title="Edit reminder"
                  onClick={(event) => {
                    if ((event.target as Element).closest("button")) return;
                    if (window.getSelection()?.toString()) return;
                    startEdit(reminder);
                  }}
                >
                  <td className="reminder-actions-cell">
                    <div className="reminder-actions">
                      <IconButton
                        id={`edit-reminder-${reminder.id}`}
                        icon="hero-pencil-square"
                        plain
                        label={`Edit reminder: ${reminder.message}`}
                        tooltip="Edit reminder"
                        onClick={() => startEdit(reminder)}
                      />
                      <IconButton
                        id={`delete-reminder-${reminder.id}`}
                        icon="hero-trash"
                        danger
                        label={`Delete reminder: ${reminder.message}`}
                        tooltip="Delete reminder"
                        disabled={remove.isPending}
                        onClick={() => {
                          setError("");
                          setDeleting(reminder);
                        }}
                      />
                    </div>
                  </td>
                  <td className="reminder-list-message">{reminder.message}</td>
                  <td className="reminder-when-cell">
                    <time dateTime={reminder.dueAt}>
                      {when(reminder.dueAt)}
                    </time>
                    <small className="muted">
                      {Date.parse(reminder.dueAt) > now
                        ? `in ${formatDistanceStrict(Date.parse(reminder.dueAt), now)}`
                        : "due now"}
                    </small>
                  </td>
                </tr>
              ))}
              {reminders.length > 0 && (
                <TableEdge table={table} direction="next" columns={3} />
              )}
            </tbody>
          </table>
        </TableWindowScroll>
        {!!table.data && <TableRange table={table} />}
      </section>
      {deleting && (
        <DeleteReminderDialog
          message={deleting.message}
          onCancel={() => setDeleting(null)}
          onDelete={() => {
            remove.mutate(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </dialog>
  );
}

function DeleteReminderDialog({
  message,
  onCancel,
  onDelete,
}: {
  message: string;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const modal = ref.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);
  return (
    <dialog
      id="delete-reminder-dialog"
      aria-labelledby="delete-reminder-title"
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
    >
      <h2 id="delete-reminder-title">Delete reminder?</h2>
      <p>{message}</p>
      <div className="dialog-footer">
        <button
          type="button"
          className="secondary"
          onClick={onCancel}
          autoFocus
        >
          Cancel
        </button>
        <button type="button" className="danger" onClick={onDelete}>
          Delete
        </button>
      </div>
    </dialog>
  );
}
