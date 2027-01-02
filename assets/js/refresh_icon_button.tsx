import React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { IconButton } from "./icon_button";
import { workspaceSessionsKey } from "./workspace_sessions";

// A plain refresh icon that runs `refresh`, spins while it works, shows a
// failure in its tooltip, and reloads the dashboard when it settles.
export function RefreshIconButton({
  label,
  refresh,
}: {
  label: string;
  refresh: () => Promise<unknown>;
}) {
  const cache = useQueryClient();
  const run = useMutation({
    mutationFn: refresh,
    // Sessions too: a checkout refresh can drop a session's stale PR.
    onSettled: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: ["dashboard"] }),
        cache.invalidateQueries({ queryKey: workspaceSessionsKey }),
      ]),
  });
  return (
    <IconButton
      icon="hero-arrow-path"
      label={label}
      tooltip={
        run.error
          ? `Refresh failed: ${run.error.message}`
          : run.isPending
            ? "Refreshing…"
            : label
      }
      plain
      busy={run.isPending}
      disabled={run.isPending}
      onClick={() => run.mutate()}
    />
  );
}
