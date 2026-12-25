import { useState } from "react";
import { headers, rpc, unwrap } from "./api";
import { formatDateTime, formatTime } from "./dates";
import { webUrl } from "./ticket_reference";

export type Step = "implement" | "push" | "request_review" | "deploy_beta";
export type Approval = { step: Step; grantedBy: string; grantedAt: string };
export type Claim = { holder: string; expiresAt: string };
export type Evidence = {
  commit: string;
  environment: string;
  result: "passed" | "failed";
  summary: string | null;
  links: string[];
  recordedBy: string;
  recordedAt: string;
  // Null without a pull request to compare the commit with.
  current: boolean | null;
};

const STEPS: Record<Step, string> = {
  implement: "Implement",
  push: "Push",
  request_review: "Request review",
  deploy_beta: "Deploy to beta",
};

// Runs a change, holding its error for the row to show.
function useChange(onChanged: () => unknown) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (change: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await change();
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save it.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function ChangeError({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="error">
      {error}
    </p>
  ) : null;
}

// The coordinator holding an item's work, which a person can take away.
export function PlanClaim({
  claim,
  name,
  ticketId,
  repositoryId,
  onChanged,
}: {
  claim: Claim;
  name: string;
  ticketId: string;
  repositoryId: string;
  onChanged: () => unknown;
}) {
  const { busy, error, run } = useChange(onChanged);
  return (
    <div className="plan-entry-deps plan-claim">
      <span>
        Claimed by <strong>{claim.holder}</strong> until{" "}
        <time
          dateTime={claim.expiresAt}
          title={formatDateTime(claim.expiresAt)}
        >
          {formatTime(claim.expiresAt)}
        </time>
      </span>
      <button
        type="button"
        className="secondary small"
        aria-label={`Release ${claim.holder}'s claim on ${name}`}
        disabled={busy}
        onClick={() =>
          void run(() =>
            unwrap(
              rpc.releaseClaim({
                headers: headers(),
                input: { ticketId, repositoryId },
              }),
            ),
          )
        }
      >
        Release
      </button>
      <ChangeError error={error} />
    </div>
  );
}

// What a person authorizes for the ticket, in every repository it changes.
export function PlanApprovals({
  ticketId,
  identifier,
  approvals,
  onChanged,
}: {
  ticketId: string;
  identifier: string;
  approvals: Approval[];
  onChanged: () => unknown;
}) {
  const { busy, error, run } = useChange(onChanged);
  return (
    <div
      className="plan-entry-deps plan-approvals"
      role="group"
      aria-label={`Approved for ${identifier}`}
    >
      <span className="muted">Approved:</span>
      {(Object.keys(STEPS) as Step[]).map((step) => {
        const approval = approvals.find((a) => a.step === step);
        return (
          <label
            key={step}
            title={
              approval
                ? `${approval.grantedBy}, ${formatDateTime(approval.grantedAt)}`
                : `Not approved for ${identifier}`
            }
          >
            <input
              type="checkbox"
              checked={Boolean(approval)}
              disabled={busy}
              onChange={(event) => {
                const granted = event.target.checked;
                void run(() =>
                  unwrap(
                    rpc.setTicketApproval({
                      headers: headers(),
                      input: { ticketId, step, granted },
                    }),
                  ),
                );
              }}
            />
            {STEPS[step]}
          </label>
        );
      })}
      <ChangeError error={error} />
    </div>
  );
}

export function PlanEvidence({ evidence }: { evidence: Evidence[] }) {
  return (
    <ul className="plan-evidence" aria-label="Test evidence">
      {evidence.map((test) => (
        <li key={test.environment}>
          <span
            className={`plan-evidence-result plan-evidence-${test.current === false ? "stale" : test.result}`}
          >
            {test.result === "passed" ? "Passed" : "Failed"} on{" "}
            {test.environment}
            {test.current === false && " · Out of date"}
          </span>
          <code title={test.commit}>{test.commit.slice(0, 8)}</code>
          {test.current === false && (
            <span className="muted">The pull request has changed since.</span>
          )}
          {test.current === null && (
            <span className="muted">No pull request to compare with</span>
          )}
          {test.summary && <span>{test.summary}</span>}
          {test.links.filter(webUrl).map((link, index) => (
            <a key={link} href={link} target="_blank" rel="noreferrer">
              Link {index + 1}
            </a>
          ))}
          <span className="muted">
            {test.recordedBy}, {formatDateTime(test.recordedAt)}
          </span>
        </li>
      ))}
    </ul>
  );
}
