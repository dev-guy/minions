defmodule Minions.Integrations.TicketProviders do
  @moduledoc "Resolve ticket operations from a saved system, never a client-supplied host or URL."
  require Ash.Query
  import Minions.Workflow.Store
  alias Minions.Workflow.{Ticket, TicketSystem}
  alias Minions.Integrations.{GitHubIssues, Jira, Linear}

  defp adapter(%{provider: "github"}), do: GitHubIssues
  defp adapter(%{provider: "jira"}), do: Jira

  defp enabled_system(id) do
    system = get(TicketSystem, id)
    unless system.enabled, do: fail("disabled_system", "This ticket system is disabled.")
    system
  end

  def search(user, args) do
    system = enabled_system(args.ticket_system_id)
    term = String.trim(args.term || "")
    cursor = Map.get(args, :cursor)
    tracked = Map.get(args, :tracked, false)
    term = normalize_term(system, term)

    cond do
      system.provider == "linear" ->
        filters = Map.take(args, [:team_prefixes, :assignee_ids, :cycle_ids, :status_ids])

        Linear.search(
          user,
          term,
          cursor,
          if(tracked, do: "tracked", else: "linear"),
          nil,
          filters
        )

      term == "" ->
        fail("search_required", "Enter an issue key or keywords.")

      tracked ->
        tracked(system, term, cursor)

      true ->
        {issues, next} = adapter(system).search(user, system, term, cursor)
        ids = Enum.map(issues, & &1.external_id)

        saved =
          Ticket
          |> Ash.Query.filter(ticket_system_id == ^system.id and external_id in ^ids)
          |> Ash.read!()
          |> Map.new(&{&1.external_id, &1})

        nodes = Enum.map(issues, &node(system, &1, saved[&1.external_id]))
        page(nodes, next)
    end
  end

  defp normalize_term(%{provider: "jira", scope: site} = system, term) do
    term
    |> String.replace_prefix(TicketSystem.identifier(system, ""), "")
    |> String.replace_prefix("https://#{site}/browse/", "")
  end

  defp normalize_term(%{provider: "github", scope: repo}, term) do
    term |> String.downcase() |> String.replace_prefix("https://github.com/#{repo}/issues/", "#")
  end

  defp normalize_term(_, term), do: term

  defp tracked(system, term, cursor) do
    offset =
      case Integer.parse(cursor || "0") do
        {n, ""} when n in 0..2_147_483_647 -> n
        _ -> fail("invalid_cursor", "Search again to restart pagination.")
      end

    term = String.downcase(term)

    results =
      Ticket
      |> Ash.Query.for_read(:list)
      |> Ash.Query.filter(
        ticket_system_id == ^system.id and
          (contains(string_downcase(identifier), ^term) or contains(string_downcase(title), ^term))
      )
      |> Ash.read!(page: [offset: offset, limit: 25, count: true])

    page(
      Enum.map(results.results, &node(system, &1, &1)),
      if(results.more?, do: to_string(offset + 25))
    )
  end

  defp page(nodes, cursor),
    do: %{nodes: nodes, pageInfo: %{hasNextPage: not is_nil(cursor), endCursor: cursor}}

  defp node(system, issue, tracked) do
    %{
      id: reference(system, issue),
      identifier: issue.identifier,
      title: issue.title,
      url: issue.url,
      trackedTicketId: tracked && tracked.id,
      trackedArchived: !!(tracked && tracked.archived),
      state: %{name: issue.linear_status},
      assignee: %{name: issue.assignee}
    }
  end

  defp reference(%{provider: "jira"}, issue), do: issue.external_id

  defp reference(%{provider: "github"}, issue),
    do: issue.identifier |> String.split("#") |> List.last()

  def track(user, args) do
    system = enabled_system(args.ticket_system_id)

    case system.provider do
      "linear" ->
        case Ecto.UUID.cast(args.reference) do
          {:ok, id} -> Linear.track(user, id)
          _ -> fail("invalid_issue", "Choose a Linear issue.")
        end

      _ ->
        issue = fetch(user, system, args.reference)

        {:ok, ticket} =
          transaction(fn ->
            find(Ticket, ticket_system_id: system.id, external_id: issue.external_id) ||
              create(Ticket, Map.merge(issue, %{ticket_system_id: system.id, synced_at: now()}))
          end)

        %{id: ticket.id, identifier: ticket.identifier}
    end
  end

  def refresh(user, id) do
    ticket = get(Ticket, id)
    system = enabled_system(ticket.ticket_system_id)

    if system.provider == "linear" do
      Linear.refresh_ticket(user, id)
    else
      issue = fetch(user, system, reference(system, ticket))
      if issue.external_id != ticket.external_id, do: mismatch()

      {:ok, updated} =
        transaction(fn ->
          existing = get(Ticket, id)
          update(existing, Map.put(issue, :synced_at, now()))
        end)

      %{id: updated.id}
    end
  end

  defp fetch(user, system, ref) do
    issue = adapter(system).fetch(user, system, ref)
    if reference(system, issue) != ref, do: mismatch()
    issue
  end

  defp mismatch,
    do:
      fail(
        "ticket_mismatch",
        "The provider returned a different issue. The saved ticket was not changed."
      )
end
