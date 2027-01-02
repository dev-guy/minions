defmodule Minions.Repo.Migrations.PlanItemsPerRepository do
  @moduledoc """
  Plan entries name a repository as well as a ticket. Each existing entry
  becomes one item per repository its ticket already has a work item in, and a
  prerequisite ticket becomes all of that ticket's items. An entry whose ticket
  has no work item is dropped, since nothing names its repository.
  """

  use Ecto.Migration

  def up do
    repositories = ticket_repositories()

    each_plan(fn entries ->
      items =
        Enum.flat_map(entries, fn entry ->
          Enum.map(
            Map.get(repositories, entry["ticket_id"], []),
            &%{id: Ecto.UUID.generate(), ticket_id: entry["ticket_id"], repository_id: &1}
          )
        end)

      by_ticket = Enum.group_by(items, & &1.ticket_id, & &1.id)
      depends = Map.new(entries, &{&1["ticket_id"], &1["depends_on"] || []})

      dropped = entries |> Enum.map(& &1["ticket_id"]) |> Enum.reject(&Map.has_key?(by_ticket, &1))

      if dropped != [],
        do: IO.puts("Plan entries without a work item dropped: #{Enum.join(dropped, ", ")}")

      Enum.map(items, fn item ->
        deps =
          depends
          |> Map.fetch!(item.ticket_id)
          |> Enum.flat_map(&Map.get(by_ticket, &1, []))

        Map.put(item, :depends_on, deps)
      end)
    end)
  end

  def down do
    each_plan(fn entries ->
      ticket_of = Map.new(entries, &{&1["id"], &1["ticket_id"]})

      entries
      |> Enum.group_by(& &1["ticket_id"])
      |> Enum.map(fn {ticket_id, items} ->
        deps =
          items
          |> Enum.flat_map(&(&1["depends_on"] || []))
          |> Enum.map(&Map.get(ticket_of, &1))
          |> Enum.reject(&(&1 in [nil, ticket_id]))
          |> Enum.uniq()

        %{ticket_id: ticket_id, depends_on: deps}
      end)
    end)
  end

  defp each_plan(fun) do
    %{rows: rows} = repo().query!("SELECT id, entries FROM workflow_plans")

    for [id, entries] <- rows do
      repo().query!("UPDATE workflow_plans SET entries = $1 WHERE id = $2", [
        fun.(entries || []),
        id
      ])
    end
  end

  # Ticket id => repository ids of its work items, primary links first.
  defp ticket_repositories do
    %{rows: rows} =
      repo().query!("""
      SELECT DISTINCT ON (links.ticket_id, links.repository_id)
             links.ticket_id, links.repository_id, links.rank, r.name
      FROM (
        SELECT ticket_id, repository_id, 0 AS rank FROM work_items
        UNION ALL
        SELECT wit.ticket_id, wi.repository_id, 1 AS rank
        FROM work_item_tickets wit JOIN work_items wi ON wi.id = wit.work_item_id
      ) links
      JOIN repositories r ON r.id = links.repository_id
      ORDER BY links.ticket_id, links.repository_id, links.rank
      """)

    rows
    |> Enum.sort_by(fn [_, _, rank, name] -> {rank, name} end)
    |> Enum.group_by(
      fn [ticket, _, _, _] -> Ecto.UUID.load!(ticket) end,
      fn [_, repo, _, _] -> Ecto.UUID.load!(repo) end
    )
  end
end
