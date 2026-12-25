defmodule Minions.Workflow.Coordination do
  @moduledoc """
  What coordinators and people record about a plan's work: claims, test
  evidence and approvals. Each function raises `Minions.Workflow.Error` when it
  refuses.
  """

  import Minions.Workflow.Store
  alias Minions.Workflow.{Claim, Evidence, Ticket, TicketApproval}

  @default_minutes 30
  @max_minutes 240

  @doc """
  Claims the row's work for `holder`, or renews the holder's claim. Refused
  while another holder has it.
  """
  def claim(token, row, holder, minutes) do
    minutes = minutes || @default_minutes

    unless is_integer(minutes) and minutes in 1..@max_minutes,
      do: fail("invalid_minutes", "minutes must be a whole number from 1 to #{@max_minutes}.")

    unless is_binary(holder) and String.trim(holder) != "",
      do: fail("holder_required", "Send holder: a name for this coordinator.")

    unless row.identifier, do: fail("not_found", "This item's ticket is no longer tracked.")
    holder = String.trim(holder)

    # The transaction takes the workflow lock, so two claims can't both win.
    {:ok, claim} =
      transaction(fn ->
        key = [ticket_id: row.ticket_id, repository_id: row.repository_id]
        current = find(Claim, key)

        if current && live?(current) && !held_by?(current, token, holder),
          do:
            fail(
              "claimed",
              "#{current.holder} holds this until #{DateTime.to_iso8601(current.expires_at)}."
            )

        attrs = %{
          holder: holder,
          agent_token_id: token.id,
          expires_at: DateTime.add(now(), minutes, :minute)
        }

        upsert(Claim, key, Map.merge(attrs, Map.new(key)))
      end)

    claim
  end

  @doc "Releases the holder's own claim. Succeeds when there's nothing to release."
  def release(token, row, holder) do
    {:ok, _} =
      transaction(fn ->
        claim = find(Claim, ticket_id: row.ticket_id, repository_id: row.repository_id)

        cond do
          is_nil(claim) -> :ok
          held_by?(claim, token, holder) -> Ash.destroy!(claim)
          live?(claim) -> fail("claimed", "#{claim.holder} holds this, not you.")
          true -> :ok
        end
      end)

    :ok
  end

  @doc "Releases a claim whoever holds it, for a person."
  def force_release(ticket_id, repository_id) do
    {:ok, _} =
      transaction(fn ->
        claim = find(Claim, ticket_id: ticket_id, repository_id: repository_id)
        if claim, do: Ash.destroy!(claim)
        :ok
      end)

    %{}
  end

  def live?(claim), do: DateTime.after?(claim.expires_at, now())

  defp held_by?(claim, token, holder),
    do: claim.agent_token_id == token.id and claim.holder == holder

  @doc "Records a test of the row's work item."
  def record_evidence(token, row, params) do
    unless row.work_item,
      do: fail("no_work_item", "This item has no work item to record evidence on.")

    commit = params["commit"]

    create(Evidence, %{
      work_item_id: row.work_item.id,
      commit: if(is_binary(commit), do: String.downcase(commit), else: commit),
      environment: params["environment"],
      result: params["result"],
      summary: params["summary"],
      links: params["links"] || [],
      recorded_by: "#{token.user.username || token.user.email} (#{token.name})"
    })
  end

  @doc "Grants or withdraws one step for a ticket."
  def set_approval(user, ticket_id, step, granted) do
    {:ok, _} =
      transaction(fn ->
        get(Ticket, ticket_id)
        current = find(TicketApproval, ticket_id: ticket_id, step: step)

        cond do
          granted and is_nil(current) ->
            create(TicketApproval, %{
              ticket_id: ticket_id,
              step: step,
              granted_by: to_string(user.username || user.email)
            })

          !granted and current != nil ->
            Ash.destroy!(current)

          true ->
            :ok
        end

        :ok
      end)

    %{}
  end
end
