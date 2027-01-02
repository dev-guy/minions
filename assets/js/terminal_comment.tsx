import React from "react";
import { useQuery } from "@tanstack/react-query";
import { loadWorkspace } from "./api";
import { CheckoutCommentCell } from "./rich_comment";

const ADD_NOTES = (
  <span className="inline-flex items-center gap-1" aria-hidden="true">
    +
    <span className="hero-pencil-square size-4" />
  </span>
);

// The session header's checkout notes. Clicking or hovering them shows them
// whole, where the pencil edits them; with none, + and a pencil icon open the editor.
export function TerminalComment({ checkoutId }: { checkoutId: string }) {
  const workspace = useQuery({
    queryKey: ["dashboard", "workspace"],
    queryFn: loadWorkspace,
    staleTime: 5_000,
  });
  const checkout = workspace.data?.checkouts.find(
    (entry) => entry.id === checkoutId,
  );
  return (
    <div className="terminal-comment">
      {checkout ? (
        <CheckoutCommentCell
          id={`terminal-comment-${checkout.id}-add`}
          checkoutId={checkout.id}
          comment={checkout.comment}
          className="terminal-comment-text"
          addClassName="secondary terminal-comment-add"
          addContent={ADD_NOTES}
        />
      ) : (
        <button
          type="button"
          className="secondary small"
          disabled
          aria-label={workspace.isError ? undefined : "Loading notes"}
          title={
            workspace.isError
              ? "Could not load the checkout's notes"
              : "Loading notes…"
          }
        >
          {workspace.isError ? "Notes unavailable" : ADD_NOTES}
        </button>
      )}
    </div>
  );
}
