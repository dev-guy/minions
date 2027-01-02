import React, { useEffect, useRef } from "react";

// After a reservation, offers to show the reserved checkout in Workspace,
// clearing the Workspace filters for that visit and highlighting its row.
export function ShowReservedDialog({
  path,
  onShow,
  onClose,
}: {
  path?: string;
  onShow: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    document.getElementById("show-reserved-confirm")?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      id="show-reserved-dialog"
      aria-labelledby="show-reserved-title"
      aria-describedby="show-reserved-description"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id="show-reserved-title">Work on the reserved checkout?</h2>
      <p id="show-reserved-description">
        Reset the Workspace filters and highlight{" "}
        {path ? <code>{path}</code> : "the reserved checkout"}.
      </p>
      <div className="dialog-footer">
        <button
          id="show-reserved-cancel"
          type="button"
          className="secondary"
          onClick={onClose}
        >
          Not now
        </button>
        <button
          id="show-reserved-confirm"
          type="button"
          onClick={() => {
            onShow();
            onClose();
          }}
        >
          Show checkout
        </button>
      </div>
    </dialog>
  );
}
