import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";
import { CopyIconButton } from "./checkout_path";
import { formatDate, formatDateTime } from "./dates";

type Token = {
  id: string;
  name: string;
  expires_at: string;
  last_used_at: string | null;
};

const key = ["agent-tokens"];

function RevokeDialog({
  token,
  onClose,
}: {
  token: Token;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cache = useQueryClient();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const revoke = useMutation({
    mutationFn: () =>
      unwrap(
        rpc.revokeAgentToken({ headers: headers(), input: { id: token.id } }),
      ),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: key });
      void cache.invalidateQueries({ queryKey: ["agent-launch"] });
      onClose();
    },
  });
  return (
    <dialog
      ref={ref}
      id="revoke-agent-token"
      aria-labelledby="revoke-agent-token-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!revoke.isPending) onClose();
      }}
    >
      <h2 id="revoke-agent-token-title">Revoke {token.name}?</h2>
      <p>
        Coordinators using it lose access right away, and what they claimed is
        released.
      </p>
      {revoke.error && (
        <p role="alert" className="error">
          {revoke.error.message}
        </p>
      )}
      <div className="dialog-footer">
        <button
          type="button"
          className="secondary"
          disabled={revoke.isPending}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="button"
          id="confirm-revoke-agent-token"
          className="danger"
          disabled={revoke.isPending}
          aria-busy={revoke.isPending}
          onClick={() => revoke.mutate()}
        >
          Revoke
        </button>
      </div>
    </dialog>
  );
}

// Tokens for coordinators that read plans through the local API.
export function AgentAccessSettings() {
  const cache = useQueryClient();
  const [name, setName] = useState("");
  const [revoking, setRevoking] = useState<Token | null>(null);
  const tokens = useQuery({
    queryKey: key,
    queryFn: async () =>
      (
        (await unwrap(rpc.agentTokens({ headers: headers() }))) as {
          tokens: Token[];
        }
      ).tokens,
  });
  const create = useMutation({
    mutationFn: async () =>
      (await unwrap(
        rpc.createAgentToken({
          headers: headers(),
          input: { name: name.trim() },
        }),
      )) as Token & { token: string },
    onSuccess: async () => {
      setName("");
      await cache.invalidateQueries({ queryKey: key });
      void cache.invalidateQueries({ queryKey: ["agent-launch"] });
    },
  });
  return (
    <section
      id="agent-access-settings"
      className="panel terminal-settings"
      aria-labelledby="agent-access-title"
    >
      <h2 id="agent-access-title">API Keys</h2>
      <p className="muted">
        A token lets a coordinator on this machine read plans, claim steps and
        record test evidence. It can&apos;t clear prerequisites or say where
        something is deployed; only you can. Choose one by name when you start a
        skill that needs it.
      </p>
      <form
        id="create-agent-token-form"
        className="agent-token-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() && !create.isPending) create.mutate();
        }}
      >
        <label>
          Token name
          <input
            id="agent-token-name"
            value={name}
            maxLength={60}
            placeholder="Coordinator"
            disabled={create.isPending}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button
          id="create-agent-token"
          disabled={!name.trim() || create.isPending}
          aria-busy={create.isPending}
        >
          Create token
        </button>
      </form>
      {create.error && (
        <p role="alert" className="error">
          {create.error.message}
        </p>
      )}
      {create.data && (
        <div className="agent-token-created" role="status">
          <p>
            Copy <strong>{create.data.name}</strong>&apos;s token now. minions
            won&apos;t show it again.
          </p>
          <code id="agent-token-value">{create.data.token}</code>
          <CopyIconButton
            text={create.data.token}
            label={`Copy ${create.data.name}'s token`}
            tooltip="Copy token"
          />{" "}
          <button
            type="button"
            className="secondary small"
            onClick={() => create.reset()}
          >
            Hide
          </button>
        </div>
      )}
      {tokens.isPending && <p role="status">Loading tokens…</p>}
      {tokens.error && (
        <p role="alert" className="error">
          {tokens.error.message}
        </p>
      )}
      {tokens.data?.length === 0 && <p className="muted">No tokens yet.</p>}
      {Boolean(tokens.data?.length) && (
        <ul className="agent-tokens" id="agent-tokens">
          {tokens.data?.map((token) => (
            <li key={token.id}>
              <strong>{token.name}</strong>
              <span className="muted">
                Expires {formatDate(token.expires_at)} ·{" "}
                {token.last_used_at
                  ? `Last used ${formatDateTime(token.last_used_at)}`
                  : "Never used"}
              </span>
              <button
                type="button"
                className="secondary small"
                aria-label={`Revoke ${token.name}`}
                onClick={() => setRevoking(token)}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
      {revoking && (
        <RevokeDialog token={revoking} onClose={() => setRevoking(null)} />
      )}
    </section>
  );
}
