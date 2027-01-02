defmodule Minions.Integrations.TicketRefresh do
  @moduledoc """
  Refreshes saved tickets without importing new ones. Open tickets follow the
  saved interval. Finished ones can still change cycle, so they refresh daily
  until archived.
  """

  require Ash.Query
  alias Minions.Workflow.{Actions, JiraConnection, LinearConnection, RefreshSettings, Ticket}

  @finished_seconds 86_400
  # Spreads a backlog over several runs. Picked at random so tickets that keep
  # failing cannot hold up the rest.
  @finished_per_run 10

  def sync(now \\ DateTime.utc_now()) do
    cutoff = DateTime.add(now, -RefreshSettings.current().ticket_minutes * 60)

    finished_cutoff = DateTime.add(now, -@finished_seconds)

    {finished, open} =
      Ticket
      |> Ash.Query.filter(ticket_system.enabled and (is_nil(synced_at) or synced_at <= ^cutoff))
      |> Ash.read!(load: [:ticket_system])
      |> Enum.split_with(&complete?/1)

    finished =
      finished
      |> Enum.filter(&(not &1.archived and synced_before?(&1, finished_cutoff)))
      |> Enum.take_random(@finished_per_run)

    tickets = open ++ finished

    # Tracked snapshots are shared. Try connected users in order so a ticket that
    # one user cannot access can still refresh through another connection.
    linear_users =
      LinearConnection
      |> Ash.Query.filter(status == "connected")
      |> Ash.read!(authorize?: false, load: [:user])
      |> Enum.map(& &1.user)

    jira_users =
      JiraConnection
      |> Ash.read!(authorize?: false, load: [:user])
      |> Enum.group_by(& &1.ticket_system_id, & &1.user)

    failures =
      for ticket <- tickets,
          users = users_for(ticket.ticket_system, linear_users, jira_users),
          users != [],
          not Enum.any?(users, &refreshed?(&1, ticket)),
          do: ticket.id

    case failures do
      [] -> {:ok, %{}}
      ids -> {:error, RuntimeError.exception("Could not refresh #{length(ids)} tracked tickets.")}
    end
  end

  defp synced_before?(%{synced_at: nil}, _cutoff), do: true
  defp synced_before?(ticket, cutoff), do: DateTime.compare(ticket.synced_at, cutoff) != :gt

  # GitHub Issues uses the repository's local gh identity.
  defp users_for(%{provider: "github"}, _, _), do: [nil]
  defp users_for(%{provider: "jira", id: id}, _, accounts), do: Map.get(accounts, id, [])
  defp users_for(%{provider: "linear"}, users, _), do: users

  defp complete?(%{linear_state_type: type}) when type in ["completed", "canceled"], do: true

  # Existing snapshots predate state types. Recognize standard terminal names
  # until the next successful refresh supplies the authoritative state type.
  defp complete?(%{linear_state_type: nil, linear_status: status}) when is_binary(status),
    do: String.downcase(status) in ["done", "canceled", "cancelled"]

  defp complete?(_ticket), do: false

  defp refreshed?(user, ticket) do
    match?({:ok, _}, Actions.run(:refresh_ticket, %{ticket_id: ticket.id}, user))
  end
end
