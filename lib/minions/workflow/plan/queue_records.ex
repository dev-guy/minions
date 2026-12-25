defmodule Minions.Workflow.Plan.QueueRecords do
  @moduledoc "Reads the claims, evidence and approvals `Minions.Workflow.Plan.Queue` shows."

  require Ash.Query

  alias Minions.Workflow.{Claim, Evidence, TicketApproval}
  alias Minions.Workflow.Plan.{QueueApproval, QueueClaim, QueueEvidence}

  @doc "Unexpired claims by `{ticket_id, repository_id}`."
  def claims([], _opts), do: %{}

  def claims(ticket_ids, opts) do
    Claim
    |> Ash.Query.filter(ticket_id in ^ticket_ids and expires_at > ^DateTime.utc_now())
    |> Ash.read!(opts)
    |> Map.new(
      &{{&1.ticket_id, &1.repository_id},
       %QueueClaim{holder: &1.holder, expires_at: &1.expires_at}}
    )
  end

  @doc "Approvals by ticket id, in the order the steps happen."
  def approvals([], _opts), do: %{}

  def approvals(ticket_ids, opts) do
    TicketApproval
    |> Ash.Query.filter(ticket_id in ^ticket_ids)
    |> Ash.Query.sort(inserted_at: :asc)
    |> Ash.read!(opts)
    |> Enum.group_by(
      & &1.ticket_id,
      &%QueueApproval{step: &1.step, granted_by: &1.granted_by, granted_at: &1.inserted_at}
    )
  end

  @doc """
  The latest evidence for each environment, newest first, by work item id.
  `heads` is each work item's pull request head commit.
  """
  def evidence([], _heads, _opts), do: %{}

  def evidence(work_item_ids, heads, opts) do
    Evidence
    |> Ash.Query.filter(work_item_id in ^work_item_ids)
    |> Ash.Query.distinct([:work_item_id, :environment])
    |> Ash.Query.distinct_sort(inserted_at: :desc, id: :asc)
    |> Ash.Query.sort(inserted_at: :desc)
    |> Ash.read!(opts)
    |> Enum.group_by(& &1.work_item_id, fn evidence ->
      %QueueEvidence{
        commit: evidence.commit,
        environment: evidence.environment,
        result: evidence.result,
        summary: evidence.summary,
        links: evidence.links,
        recorded_by: evidence.recorded_by,
        recorded_at: evidence.inserted_at,
        current: current?(heads[evidence.work_item_id], evidence.commit)
      }
    end)
  end

  defp current?(nil, _commit), do: nil
  # A commit can be abbreviated.
  defp current?(head, commit), do: String.starts_with?(head, commit)
end
