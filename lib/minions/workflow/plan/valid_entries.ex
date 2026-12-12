defmodule Minions.Workflow.Plan.ValidEntries do
  @moduledoc """
  Each item has a distinct ticket and repository (Ash keeps item ids unique); its ticket is
  tracked and not archived and its repository exists (unless the plan already
  had the item); and its prerequisites are items of the same plan without a loop.
  """

  use Ash.Resource.Validation

  require Ash.Query

  alias Minions.Workflow.{Repository, Ticket}

  @impl true
  def validate(changeset, _opts, context) do
    entries = Ash.Changeset.get_attribute(changeset, :entries) || []
    graph = Map.new(entries, &{&1.id, &1.depends_on})
    pairs = entries |> Enum.map(&{&1.ticket_id, &1.repository_id}) |> Enum.uniq()

    cond do
      length(pairs) != length(entries) ->
        error("A ticket can only appear once per repository in a plan.")

      Enum.any?(graph, fn {_, deps} -> Enum.any?(deps, &(not Map.has_key?(graph, &1))) end) ->
        error("Prerequisites must be selected in this plan.")

      Enum.any?(Map.keys(graph), &reaches_itself?(&1, graph)) ->
        error("A plan item cannot depend on itself, directly or indirectly.")

      not available?(entries, changeset.data.entries, context) ->
        error("A selected ticket is no longer available.")

      not repositories_exist?(entries, changeset.data.entries, context) ->
        error("A selected repository is no longer available.")

      true ->
        :ok
    end
  end

  defp error(message), do: {:error, field: :entries, message: message}

  defp reaches_itself?(start, graph),
    do: reaches?(Map.fetch!(graph, start), start, graph, MapSet.new())

  defp reaches?([], _target, _graph, _seen), do: false
  defp reaches?([target | _], target, _graph, _seen), do: true

  defp reaches?([id | rest], target, graph, seen) do
    if MapSet.member?(seen, id),
      do: reaches?(rest, target, graph, seen),
      else: reaches?(Map.fetch!(graph, id) ++ rest, target, graph, MapSet.put(seen, id))
  end

  # A ticket already in the plan may stay after it's archived or deleted.
  defp available?(entries, previous, context) do
    added = added(entries, previous, :ticket_id)

    added == [] or
      count(Ash.Query.filter(Ticket, id in ^added and archived == false), context) ==
        length(added)
  end

  defp repositories_exist?(entries, previous, context) do
    added = added(entries, previous, :repository_id)

    added == [] or
      count(Ash.Query.filter(Repository, id in ^added), context) == length(added)
  end

  defp added(entries, previous, field) do
    kept = MapSet.new(previous || [], &Map.get(&1, field))
    entries |> Enum.map(&Map.get(&1, field)) |> Enum.uniq() |> Enum.reject(&(&1 in kept))
  end

  defp count(query, context),
    do: query |> Ash.Query.select([:id]) |> Ash.read!(Ash.Context.to_opts(context)) |> length()
end
