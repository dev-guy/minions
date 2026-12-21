import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Tree, type NodeRendererProps, type TreeApi } from "react-arborist";
import { TicketLink } from "./ticket_link";
import { rpc, headers, unwrap, type Dashboard, type Ticket } from "./api";

type Folder = {
  id: string;
  name: string;
  git_checkout?: boolean;
  children?: Folder[];
};
type Checkout = {
  path: string;
  kind: "checkout" | "empty" | "nonempty";
  repository: string | null;
  inside_git_checkout: boolean;
  children: Folder[];
};
type Choice = {
  id: string;
  branch: string | null;
  status: string;
  unavailable_reason: string | null;
  branch_mismatch: boolean;
  pull_request: { number: number; url: string; title: string | null } | null;
};

function FolderRow({ node, style }: NodeRendererProps<Folder>) {
  return (
    <div
      style={style}
      className={`workspace-folder-row${node.isSelected ? " selected" : ""}`}
    >
      <button
        type="button"
        className="quiet workspace-folder-expand"
        aria-label={`${node.isOpen ? "Collapse" : "Expand"} ${node.data.name}`}
        onClick={(event) => {
          event.stopPropagation();
          node.toggle();
        }}
        tabIndex={-1}
      >
        <span aria-hidden="true">{node.isOpen ? "▾" : "▸"}</span>
      </button>
      <span className="hero-folder size-4" aria-hidden="true" />
      <span title={node.id}>{node.data.name}</span>
    </div>
  );
}

// Whether `path` is `parent` or a folder beneath it.
const isWithin = (path: string, parent: string) => {
  const base = parent.replace(/\/+$/, "");
  return path === base || path.startsWith(`${base}/`);
};

// The last segment of a folder path, the default checkout name.
const baseName = (path: string) => path.split("/").filter(Boolean).at(-1) ?? "";

export function TicketWorkspace({
  ticket,
  mode = "create",
  initialPath = "",
  dashboard,
  onAddDirectory,
  close,
  done,
}: {
  ticket?: Ticket;
  mode?: "create" | "add" | "checkout";
  initialPath?: string;
  dashboard: Dashboard;
  onAddDirectory: () => void;
  close: () => void;
  // Gets the checkout's ID when this reserved one for the ticket.
  done: (reservedCheckoutId?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const tree = useRef<TreeApi<Folder>>(null);
  const [path, setPath] = useState(initialPath);
  const [children, setChildren] = useState<Record<string, Folder[]>>({});
  const [repositoryId, setRepositoryId] = useState("");
  const [folderName, setFolderName] = useState("");
  // Add mode: the new checkout's name, the selected folder's name by default.
  const [checkoutTitle, setCheckoutTitle] = useState(baseName(initialPath));
  const [cloneName, setCloneName] = useState("");
  const [cloneNameEdited, setCloneNameEdited] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [choice, setChoice] = useState("");
  // Ticket mode: reuse an existing checkout or clone a repository.
  const [source, setSource] = useState<"" | "existing" | "clone">("");
  // Ticket mode: the chosen checkout's id, or "new" while cloning.
  const [target, setTarget] = useState("");
  // The folder a ticket clone created, reused if a work item choice follows.
  const [createdPath, setCreatedPath] = useState("");
  const roots = dashboard.roots.filter((root) => root.enabled);
  const repositories = [...dashboard.repositories].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, {
      sensitivity: "base",
      numeric: true,
    }),
  );
  const ticketRepositoryId = ticket
    ? (dashboard.items.find(
        (item) =>
          item.repositoryId &&
          (item.ticketId === ticket.id ||
            item.additionalTickets.some((t) => t.id === ticket.id)),
      )?.repositoryId ?? (repositories.length === 1 ? repositories[0].id : ""))
    : "";
  useEffect(() => {
    if (ticketRepositoryId) chooseTicketRepository(ticketRepositoryId);
    // Only the initial guess; later choices are the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const repositoryCheckouts = dashboard.checkouts
    .filter((c) => !c.removedAt)
    .sort((a, b) => a.path.localeCompare(b.path));
  const reservationTicket = (checkoutId: string) => {
    const reservation = dashboard.reservations.find(
      (r) => r.checkoutId === checkoutId && !r.releasedAt,
    );
    if (!reservation) return null;
    const item = dashboard.items.find((i) => i.id === reservation.workItemId);
    return (
      dashboard.tickets.find((t) => t.id === item?.ticketId)?.identifier ??
      "another work item"
    );
  };
  const checkoutUnavailable = (c: Dashboard["checkouts"][number]) => {
    const reservedBy = reservationTicket(c.id);
    if (reservedBy) return `Reserved by ${reservedBy}`;
    if (!c.available) return c.error || "Unavailable";
    return null;
  };
  // Free checkouts first, so the ones a ticket can take lead the list.
  const listedCheckouts = [...repositoryCheckouts].sort(
    (a, b) =>
      Number(!!checkoutUnavailable(a)) - Number(!!checkoutUnavailable(b)),
  );
  const freeCount = listedCheckouts.filter(
    (c) => !checkoutUnavailable(c),
  ).length;
  const ticketCloning = !!ticket && source === "clone";
  const samePath = (a: string, b: string) =>
    a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
  // Add mode refuses a folder that is already a checkout.
  const existingCheckout =
    mode === "add" && !ticket && path
      ? dashboard.checkouts.find((c) => !c.removedAt && samePath(c.path, path))
      : undefined;
  const adding = !ticket && mode === "add";
  const checkingOut = !ticket && mode === "checkout";
  // Cloning picks a parent folder, never an existing destination.
  const cloning = !ticket && mode === "create";
  const pickingCloneParent = cloning || ticketCloning;
  const reservedPaths = new Set(
    dashboard.checkouts
      .filter((item) => reservationTicket(item.id))
      .map((item) => item.path),
  );
  const gitPaths = dashboard.checkouts
    .filter((item) => item.repositoryId && item.available && !item.removedAt)
    .map((item) => item.path);
  const blockedPaths = [...reservedPaths, ...gitPaths];
  const blockedParent = (folderPath: string) =>
    blockedPaths.some(
      (reserved) =>
        folderPath === reserved ||
        folderPath.startsWith(reserved.replace(/\/$/, "") + "/"),
    );
  const checkout = useQuery({
    queryKey: ["workspace-checkout", path],
    queryFn: async () =>
      (await unwrap(
        rpc.browseWorkspaceCheckout({ headers: headers(), input: { path } }),
      )) as Checkout,
    enabled: !!path,
    retry: false,
    staleTime: 0,
  });
  useEffect(() => {
    dialog.current?.showModal();
    return () => dialog.current?.close();
  }, []);
  useEffect(() => {
    if (checkout.data) {
      const data = checkout.data;
      setChildren((current) => ({ ...current, [path]: data.children }));
    }
  }, [checkout.data, path]);
  useEffect(() => {
    // A newly loaded child may not have been visible when Arborist first selected it.
    if (path)
      tree.current?.setSelection({
        ids: [path],
        anchor: path,
        mostRecent: path,
      });
  }, [path, children]);
  // The tree opens to the folder it starts on: its ancestors' children load, then they open.
  const [revealPath, setRevealPath] = useState(initialPath);
  useEffect(() => {
    if (!initialPath) return;
    const root = roots.find((r) => isWithin(initialPath, r.path));
    if (!root) return setRevealPath("");
    const rootPath = root.path.replace(/\/+$/, "");
    const segments = initialPath
      .slice(rootPath.length)
      .split("/")
      .filter(Boolean)
      .slice(0, -1);
    // The root's node keeps its configured path; folders beneath it are joined paths.
    const ancestors = [
      root.path,
      ...segments.map(
        (_, index) => `${rootPath}/${segments.slice(0, index + 1).join("/")}`,
      ),
    ];
    void Promise.all(ancestors.map(loadFolders));
    // Only the starting folder; later navigation is the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!revealPath || !tree.current?.get(revealPath)) return;
    tree.current.openParents(revealPath);
    void tree.current.scrollTo(revealPath, "center");
    setRevealPath("");
  }, [children, revealPath]);
  const selectPath = (next: string) => {
    if (busy || next === path) return;
    setPath(next);
    setError("");
    setCheckoutTitle(baseName(next));
    if (!cloning && !ticket) setRepositoryId("");
    setChoices(null);
    setChoice("");
    setFolderName("");
    setCreating(false);
  };
  const loadFolders = async (folderPath: string) => {
    if (busy) return;
    try {
      const listing = (await unwrap(
        rpc.browseWorkspaceCheckout({
          headers: headers(),
          input: { path: folderPath },
        }),
      )) as Checkout;
      setChildren((current) => ({
        ...current,
        [folderPath]: listing.children,
      }));
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not read folder",
      );
    }
  };
  const folders = (folder: Folder): Folder => ({
    ...folder,
    children: (children[folder.id] || [])
      .filter(
        (child) =>
          !pickingCloneParent ||
          (!child.git_checkout && !blockedParent(child.id)),
      )
      .map(folders),
  });
  const data = roots
    .filter((root) => !pickingCloneParent || !blockedParent(root.path))
    .map((root) => folders({ id: root.path, name: root.path }));
  const current = checkout.data;
  const safeCloneParent =
    !!current &&
    current.kind !== "checkout" &&
    !current.inside_git_checkout &&
    !blockedParent(current.path);
  // Mirrors the server's folder name rules.
  const validCloneName = (name: string) =>
    !["", ".", ".."].includes(name.trim()) &&
    !/[\\/]/.test(name) &&
    !name.includes("\0");
  const noCloneParents = pickingCloneParent && data.length === 0;
  const showDirectoryHelp =
    roots.length === 0 || repositories.length === 0 || noCloneParents;
  const scan = async () => {
    setScanning(true);
    setError("");
    try {
      await unwrap(rpc.rescan({ headers: headers() }));
      done();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not scan directories.",
      );
    } finally {
      setScanning(false);
    }
  };
  const valid =
    !!current &&
    (cloning
      ? safeCloneParent && !!repositoryId && validCloneName(cloneName)
      : adding
        ? !existingCheckout && !!checkoutTitle.trim()
        : current.kind !== "nonempty") &&
    !checkout.isFetching &&
    !checkout.isError;
  const ticketValid = !ticket
    ? false
    : target === "new"
      ? !!createdPath ||
        (safeCloneParent &&
          !!repositoryId &&
          (current?.kind === "empty" || validCloneName(cloneName)) &&
          !checkout.isFetching &&
          !checkout.isError)
      : !!repositoryCheckouts.find(
          (c) => c.id === target && !checkoutUnavailable(c),
        );
  function chooseTicketRepository(id: string) {
    setRepositoryId(id);
    setChoices(null);
    setChoice("");
    setCreatedPath("");
    const name = repositories.find((repository) => repository.id === id)?.name;
    if (!cloneNameEdited)
      setCloneName(
        name && ticket
          ? `${name.split("/").pop()}-${ticket.identifier.toLowerCase().replace(/[^a-z0-9._-]+/g, "-")}`
          : "",
      );
  }
  const chooseSource = (next: "existing" | "clone") => {
    setSource(next);
    setTarget(next === "clone" ? "new" : "");
    setChoices(null);
    setChoice("");
    setError("");
  };
  const chooseTarget = (next: string) => {
    setTarget(next);
    setChoices(null);
    setChoice("");
    setError("");
  };
  const chooseCloneRepository = (id: string) => {
    setRepositoryId(id);
    if (cloneNameEdited) return;
    const name = repositories.find((repository) => repository.id === id)?.name;
    setCloneName(name ? (name.split("/").pop() ?? "") : "");
  };
  return (
    <dialog
      ref={dialog}
      id="ticket-workspace-dialog"
      className="ticket-workspace-dialog"
      aria-labelledby="ticket-workspace-title"
      onCancel={(event) => {
        if (busy) event.preventDefault();
        else close();
      }}
    >
      <h2 id="ticket-workspace-title">
        {ticket
          ? "Choose a checkout"
          : adding
            ? "Add checkout"
            : checkingOut
              ? "Clone"
              : "Clone repository"}
      </h2>
      {ticket && (
        <div className="ticket-workspace-ticket" id="ticket-workspace-ticket">
          <span className="ticket-workspace-ticket-label">For ticket</span>
          <span className="ticket-workspace-ticket-name">
            <TicketLink ticket={ticket} icon to={false} />
            <span>{ticket.title}</span>
          </span>
        </div>
      )}
      <p>
        {ticket
          ? "Work in a checkout you already have, or clone a repository into a folder under one of your directories."
          : adding
            ? "Select a folder beneath a registered root. Git is optional."
            : checkingOut
              ? "Choose a repository to clone into the selected directory. Use an empty folder or create a new one below."
              : "Choose a repository, the folder to put it in, and a name for the new folder."}
      </p>
      {showDirectoryHelp && (
        <div className="stack-tight">
          <p role="status">
            {roots.length === 0
              ? "Add a directory to tell Minions where to look for checkouts."
              : repositories.length === 0
                ? "No repositories found. Scan a directory that contains a local GitHub checkout."
                : "Add a directory outside Git checkouts and reserved folders."}
          </p>
          <div className="actions">
            <button
              type="button"
              className="secondary"
              disabled={busy || scanning}
              onClick={onAddDirectory}
            >
              Add directory
            </button>
            {roots.length > 0 && repositories.length === 0 && (
              <button
                type="button"
                className="secondary"
                disabled={busy || scanning}
                onClick={() => void scan()}
              >
                {scanning ? "Scanning…" : "Scan directories"}
              </button>
            )}
          </div>
        </div>
      )}
      {cloning && (
        <label
          className="workspace-repository-choice"
          htmlFor="workspace-clone-repository"
        >
          Repository
          <select
            id="workspace-clone-repository"
            value={repositoryId}
            disabled={busy}
            onChange={(event) => chooseCloneRepository(event.target.value)}
          >
            <option value="">Choose a repository</option>
            {repositories.map((repository) => (
              <option key={repository.id} value={repository.id}>
                {repository.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {ticket && (
        <>
          <fieldset
            id="ticket-workspace-source"
            className="ticket-workspace-source"
            disabled={busy || !!createdPath}
          >
            <legend>How do you want to work on this ticket?</legend>
            <label htmlFor="ticket-workspace-source-existing">
              <input
                id="ticket-workspace-source-existing"
                type="radio"
                name="ticket-workspace-source"
                checked={source === "existing"}
                onChange={() => chooseSource("existing")}
              />
              <span>
                <strong>Use an existing checkout</strong>
                <small>
                  {freeCount === 1
                    ? "1 checkout is unreserved."
                    : `${freeCount} checkouts are unreserved.`}
                </small>
              </span>
            </label>
            <label htmlFor="ticket-workspace-source-clone">
              <input
                id="ticket-workspace-source-clone"
                type="radio"
                name="ticket-workspace-source"
                checked={source === "clone"}
                onChange={() => chooseSource("clone")}
              />
              <span>
                <strong>Clone a repository</strong>
                <small>
                  Into a new or empty folder under your directories.
                </small>
              </span>
            </label>
          </fieldset>
          {source === "clone" && (
            <label
              className="workspace-repository-choice"
              htmlFor="ticket-workspace-repository"
            >
              Repository
              <select
                id="ticket-workspace-repository"
                value={repositoryId}
                disabled={busy || !!createdPath}
                onChange={(event) => chooseTicketRepository(event.target.value)}
              >
                <option value="">Choose a repository</option>
                {repositories.map((repository) => (
                  <option key={repository.id} value={repository.id}>
                    {repository.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {source === "existing" && (
            <fieldset
              id="ticket-workspace-checkouts"
              className="ticket-workspace-checkouts"
              disabled={busy || !!createdPath}
            >
              <legend>
                Checkout
                {listedCheckouts.length > 0 && (
                  <span className="checkout-free-count">
                    {freeCount} unreserved ·{" "}
                    {listedCheckouts.length - freeCount} unavailable
                  </span>
                )}
              </legend>
              {listedCheckouts.map((c) => {
                const unavailable = checkoutUnavailable(c);
                const reservedBy = reservationTicket(c.id);
                return (
                  <label
                    key={c.id}
                    className={[
                      "workspace-reuse-choice",
                      reservedBy && "checkout-reserved",
                      unavailable && "checkout-unavailable",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    id={`ticket-workspace-checkout-${c.id}`}
                  >
                    <input
                      type="radio"
                      name="ticket-workspace-checkout"
                      value={c.id}
                      disabled={!!unavailable}
                      checked={target === c.id}
                      onChange={() => chooseTarget(c.id)}
                    />
                    <span>
                      <strong>
                        {c.title || c.path.split("/").filter(Boolean).at(-1)}
                      </strong>
                      {c.repositoryId
                        ? ` · ${repositories.find((r) => r.id === c.repositoryId)?.name ?? ""}`
                        : ""}
                      {c.branch ? ` · ${c.branch}` : ""}
                      {c.dirty ? " · uncommitted changes" : ""}
                      <small>
                        <code>{c.path}</code>
                      </small>
                      {unavailable && !reservedBy && (
                        <small>{unavailable}</small>
                      )}
                    </span>
                    <span
                      className={`checkout-state checkout-state-${reservedBy ? "reserved" : unavailable ? "unavailable" : "free"}`}
                    >
                      {reservedBy ? (
                        <>
                          <span
                            className="hero-lock-closed size-3"
                            aria-hidden="true"
                          />
                          Reserved · {reservedBy}
                        </>
                      ) : unavailable ? (
                        "Unavailable"
                      ) : (
                        "Unreserved"
                      )}
                    </span>
                  </label>
                );
              })}
              {!repositoryCheckouts.length && (
                <p className="muted">
                  No checkouts yet. Clone a repository instead.
                </p>
              )}
            </fieldset>
          )}
        </>
      )}
      {(!ticket || ticketCloning) && roots.length > 0 && (
        <>
          {pickingCloneParent && (
            <p className="muted">
              {ticketCloning
                ? "Pick a folder. An empty folder is cloned into directly; otherwise the clone goes in a new folder inside it. New folder makes one. Git checkouts and reserved folders aren't listed."
                : "Pick a parent folder. Minions will create a new folder inside it."}
            </p>
          )}
          {pickingCloneParent && data.length === 0 ? (
            <p role="status">
              No eligible parent folders in your configured directories.
            </p>
          ) : (
            <div
              className="workspace-checkout-picker"
              aria-label="Workspace checkouts"
              aria-busy={busy}
            >
              <Tree<Folder>
                ref={tree}
                data={data}
                width="100%"
                height={280}
                rowHeight={36}
                openByDefault={false}
                disableDrag
                disableDrop
                disableEdit
                disableMultiSelection
                selection={path || undefined}
                onSelect={(nodes) => {
                  if (nodes[0]) selectPath(nodes[0].id);
                }}
                onToggle={(id) => void loadFolders(id)}
              >
                {FolderRow}
              </Tree>
            </div>
          )}
        </>
      )}
      {path && !cloning && !ticket && (
        <p className="workspace-checkout-path">
          <strong>Selected checkout</strong>
          <code>{path}</code>
        </p>
      )}
      {adding && path && existingCheckout && (
        <p role="status" id="add-checkout-exists">
          This folder is already the checkout{" "}
          <strong>{existingCheckout.title || existingCheckout.path}</strong>.
          Choose another folder.
        </p>
      )}
      {adding && path && !existingCheckout && (
        <label
          className="workspace-repository-choice"
          htmlFor="add-checkout-title"
        >
          Checkout name
          <input
            id="add-checkout-title"
            value={checkoutTitle}
            maxLength={120}
            required
            disabled={busy}
            onChange={(event) => setCheckoutTitle(event.target.value)}
          />
        </label>
      )}
      {(cloning || (ticketCloning && current?.kind !== "empty")) && (
        <label
          className="workspace-repository-choice"
          htmlFor="workspace-clone-name"
        >
          New folder name
          <input
            id="workspace-clone-name"
            value={cloneName}
            disabled={busy || !!createdPath}
            onChange={(event) => {
              setCloneName(event.target.value);
              setCloneNameEdited(true);
            }}
          />
        </label>
      )}
      {(cloning || ticketCloning) && path && (
        <p className="workspace-checkout-path">
          <strong>Clones into</strong>
          <code>
            {createdPath ||
              (ticketCloning && current?.kind === "empty"
                ? path
                : `${path}/${cloneName.trim() || "…"}`)}
          </code>
        </p>
      )}
      {(!ticket || ticketCloning) && checkout.isFetching && (
        <p role="status">Checking folder…</p>
      )}
      {(!ticket || ticketCloning) && checkout.isError && (
        <p role="alert">
          {checkout.error.message}{" "}
          <button type="button" onClick={() => void checkout.refetch()}>
            Retry
          </button>
        </p>
      )}
      {pickingCloneParent &&
        !createdPath &&
        current &&
        !safeCloneParent &&
        !checkout.isFetching && (
          <p role="status">
            This folder is reserved or inside a Git checkout. Choose a different
            parent folder.
          </p>
        )}
      {!ticket && current && !checkout.isError && !checkout.isFetching && (
        <>
          {!cloning && current.kind === "checkout" && (
            <p>
              Repository: <strong>{current.repository}</strong>
            </p>
          )}
          {!adding && !cloning && current.kind === "nonempty" && (
            <p role="status">
              This folder contains entries and is not a supported GitHub
              checkout. Choose another folder or create a new one.
            </p>
          )}
          {adding && !existingCheckout && current.kind === "empty" && (
            <label
              className="workspace-repository-choice"
              htmlFor="add-checkout-repository"
            >
              This folder isn't a Git checkout. Choose a repository to clone
              into it, or add the folder as it is.
              <select
                id="add-checkout-repository"
                value={repositoryId}
                disabled={busy}
                onChange={(event) => setRepositoryId(event.target.value)}
              >
                <option value="">Don't clone a repository</option>
                {repositories.map((repository) => (
                  <option key={repository.id} value={repository.id}>
                    {repository.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {adding && !existingCheckout && current.kind === "nonempty" && (
            <p role="status" id="add-checkout-not-git">
              This folder isn't a Git checkout and already contains files, so a
              repository can't be cloned into it. Choose an empty folder to
              clone into, or add this folder as it is.
            </p>
          )}
          {!adding && !cloning && current.kind === "empty" && (
            <label
              className="workspace-repository-choice"
              htmlFor="workspace-clone-repository"
            >
              This folder is empty. Choose a repository to clone into it.
              <select
                id="workspace-clone-repository"
                value={repositoryId}
                disabled={busy}
                onChange={(event) => setRepositoryId(event.target.value)}
              >
                <option value="">Choose a repository</option>
                {repositories.map((repository) => (
                  <option key={repository.id} value={repository.id}>
                    {repository.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {/* Clones choose a parent folder; plain picks choose the folder itself. */}
      {(!ticket || ticketCloning) &&
        !createdPath &&
        current &&
        !checkout.isError &&
        !checkout.isFetching &&
        (!pickingCloneParent || safeCloneParent) && (
          <>
            <button
              id="new-workspace-folder"
              type="button"
              className="secondary"
              aria-busy={busy}
              disabled={busy}
              onClick={() => setCreating((value) => !value)}
            >
              New folder
            </button>
            {creating && (
              <form
                id="create-workspace-folder-form"
                className="workspace-new-folder"
                onSubmit={async (event) => {
                  event.preventDefault();
                  setBusy(true);
                  setError("");
                  try {
                    const created = await unwrap(
                      rpc.createWorkspaceCheckout({
                        headers: headers(),
                        input: { parent: path, name: folderName },
                      }),
                    );
                    const listing = (await unwrap(
                      rpc.browseWorkspaceCheckout({
                        headers: headers(),
                        input: { path },
                      }),
                    )) as Checkout;
                    setChildren((current) => ({
                      ...current,
                      [path]: listing.children,
                    }));
                    // Selection moves to the newly created folder after its parent refreshes.
                    setPath(created.path as string);
                    setCheckoutTitle(baseName(created.path as string));
                    // A clone keeps its repository; the new folder is its parent.
                    if (!pickingCloneParent) setRepositoryId("");
                    setChoices(null);
                    setChoice("");
                    setCreating(false);
                    setFolderName("");
                  } catch (error) {
                    setError(
                      error instanceof Error
                        ? error.message
                        : "Could not create folder",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label htmlFor="workspace-new-folder-name">Folder name</label>
                <input
                  id="workspace-new-folder-name"
                  value={folderName}
                  required
                  disabled={busy}
                  onChange={(event) => setFolderName(event.target.value)}
                  autoFocus
                />
                <button aria-busy={busy} disabled={busy || !folderName.trim()}>
                  Create folder
                </button>
              </form>
            )}
          </>
        )}
      {choices && (
        <fieldset disabled={busy} id="workspace-reuse-choices">
          <legend>Choose a workspace for this ticket</legend>
          <p>
            Continue an unreserved workspace to keep its branch, pull request,
            status, and history.
          </p>
          {choices.map((item) => (
            <label className="workspace-reuse-choice" key={item.id}>
              <input
                type="radio"
                name="workspace-choice"
                value={item.id}
                disabled={!!item.unavailable_reason}
                checked={choice === item.id}
                onChange={() => setChoice(item.id)}
              />
              <span>
                {item.branch || "No recorded branch"} ·{" "}
                {item.status.replaceAll("_", " ")}
                {item.pull_request && (
                  <a
                    className="external-link"
                    href={item.pull_request.url}
                    target="_blank"
                    rel="noreferrer"
                    data-tooltip={item.pull_request.title || undefined}
                  >
                    {" "}
                    · PR #{item.pull_request.number}
                  </a>
                )}
                {item.unavailable_reason && (
                  <small>{item.unavailable_reason}</small>
                )}
                {item.branch_mismatch && (
                  <small>
                    The selected checkout is on another branch. Reserving
                    preserves both branches.
                  </small>
                )}
              </span>
            </label>
          ))}
          <label className="workspace-reuse-choice">
            <input
              type="radio"
              name="workspace-choice"
              value="new"
              checked={choice === "new"}
              onChange={() => setChoice("new")}
            />
            Create a new workspace
          </label>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="dialog-footer">
        <button
          type="button"
          className="secondary"
          aria-busy={busy}
          disabled={busy}
          onClick={close}
        >
          Cancel
        </button>
        <button
          id="confirm-ticket-workspace"
          type="button"
          aria-busy={busy}
          disabled={
            busy ||
            (ticket
              ? !ticketValid
              : creating ||
                !valid ||
                (!adding &&
                  !cloning &&
                  current?.kind === "empty" &&
                  !repositoryId)) ||
            (!!choices && !choice)
          }
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              if (adding) {
                await unwrap(
                  rpc.addWorkspaceCheckout({
                    headers: headers(),
                    input: {
                      path,
                      title: checkoutTitle.trim(),
                      repositoryId:
                        current?.kind === "empty" && repositoryId
                          ? repositoryId
                          : undefined,
                    },
                  }),
                );
                done();
                close();
                return;
              }
              if (cloning) {
                await unwrap(
                  rpc.cloneWorkspaceCheckout({
                    headers: headers(),
                    input: {
                      parent: path,
                      name: cloneName.trim(),
                      repositoryId,
                    },
                  }),
                );
                done();
                close();
                return;
              }
              if (!ticket) {
                await unwrap(
                  rpc.prepareWorkspaceCheckout({
                    headers: headers(),
                    input: { path, repositoryId: repositoryId || undefined },
                  }),
                );
                done();
                close();
                return;
              }
              let targetPath =
                repositoryCheckouts.find((c) => c.id === target)?.path ?? "";
              // An empty folder is cloned into by startTicketWorkspace itself.
              const intoSelected =
                target === "new" && !createdPath && current?.kind === "empty";
              if (intoSelected) targetPath = path;
              else if (target === "new") {
                targetPath = createdPath;
                if (!targetPath) {
                  const created = await unwrap(
                    rpc.cloneWorkspaceCheckout({
                      headers: headers(),
                      input: {
                        parent: path,
                        name: cloneName.trim(),
                        repositoryId,
                      },
                    }),
                  );
                  targetPath = created.path as string;
                  setCreatedPath(targetPath);
                }
              }
              const result = await unwrap(
                rpc.startTicketWorkspace({
                  headers: headers(),
                  input: {
                    ticketId: ticket.id,
                    path: targetPath,
                    repositoryId: intoSelected ? repositoryId : undefined,
                    workItemId: choice && choice !== "new" ? choice : undefined,
                    createNew: choice === "new",
                  },
                }),
              );
              if (result.requires_work_item_choice) {
                // The clone now exists; the next submission reuses it.
                if (intoSelected) setCreatedPath(targetPath);
                setChoices(result.work_items as Choice[]);
                setChoice("");
                // A clone may now exist: inspect again before the next submission.
                if (path) await checkout.refetch();
              } else {
                done(result.checkout_id as string | undefined);
                close();
              }
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not start workspace",
              );
              if (path) await checkout.refetch();
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy
            ? cloning || (adding && current?.kind === "empty" && repositoryId)
              ? "Cloning…"
              : "Working…"
            : cloning
              ? "Clone repository"
              : adding
                ? current?.kind === "empty" && repositoryId
                  ? "Clone and add checkout"
                  : "Add checkout"
                : ticket
                  ? ticketCloning
                    ? "Clone and reserve"
                    : "Reserve"
                  : current?.kind === "empty"
                    ? ticket
                      ? "Clone and reserve"
                      : checkingOut
                        ? "Clone"
                        : "Clone repository"
                    : ticket
                      ? "Reserve"
                      : "Add checkout"}
        </button>
      </div>
    </dialog>
  );
}
