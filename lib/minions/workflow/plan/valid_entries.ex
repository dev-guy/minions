defmodule Minions.Workflow.Plan.ValidEntries do
  @moduledoc """
  Each item has a distinct ticket and repository (Ash keeps item ids unique); its ticket is
  tracked and not archived and its repository exists (unless the plan already
  had the item); its checkout, if it names one, is one that repository can use;
  and its prerequisites are items of the same plan, once each and without a loop.
  Only an item in the same repository can be waited for by its branch alone.
  """

  use Ash.Resource.Validation

  require Ash.Query

  alias Minions.Workflow.{Checkout, Repository, Ticket}
  alias Minions.Workflow.Plan.Prerequisites

  @impl true
  def validate(changeset, _opts, context) do
    entries = Ash.Changeset.get_attribute(changeset, :entries) || []
    graph = Prerequisites.graph(entries)
    pairs = entries |> Enum.map(&{&1.ticket_id, &1.repository_id}) |> Enum.uniq()

    cond do
      length(pairs) != length(entries) ->
        error("A ticket can only appear once per repository in a plan.")

      Enum.any?(graph, fn {_, deps} -> Enum.any?(deps, &(not Map.has_key?(graph, &1))) end) ->
        error("Prerequisites must be selected in this plan.")

      Enum.any?(graph, fn {_, deps} -> Enum.uniq(deps) != deps end) ->
        error("A plan item can name each prerequisite only once.")

      Enum.any?(Map.keys(graph), &Prerequisites.reaches?(graph, &1, &1)) ->
        error("A plan item cannot depend on itself, directly or indirectly.")

      not branches_shared?(entries) ->
        error("Only a prerequisite in the same repository can clear on its branch.")

      not available?(entries, changeset.data.entries, context) ->
        error("A selected ticket is no longer available.")

      not repositories_exist?(entries, changeset.data.entries, context) ->
        error("A selected repository is no longer available.")

      true ->
        validate_checkouts(entries, changeset.data.entries, context)
    end
  end

  # A repository's own checkouts, or a folder without Git, which any repository
  # can use. One the plan already named for that repository may stay after it's
  # removed.
  defp validate_checkouts(entries, previous, context) do
    kept = MapSet.new(previous || [], &{&1.repository_id, &1.checkout_id})

    added =
      Enum.reject(
        entries,
        &(is_nil(&1.checkout_id) or {&1.repository_id, &1.checkout_id} in kept)
      )

    repositories = checkout_repositories(Enum.map(added, & &1.checkout_id), context)

    cond do
      not Enum.all?(added, &Map.has_key?(repositories, &1.checkout_id)) ->
        error("A selected checkout is no longer available.")

      not Enum.all?(added, &(repositories[&1.checkout_id] in [nil, &1.repository_id])) ->
        error("A selected checkout belongs to another repository.")

      true ->
        :ok
    end
  end

  defp checkout_repositories([], _context), do: %{}

  defp checkout_repositories(ids, context) do
    Checkout
    |> Ash.Query.filter(id in ^ids and is_nil(removed_at))
    |> Ash.Query.select([:id, :repository_id])
    |> Ash.read!(Ash.Context.to_opts(context))
    |> Map.new(&{&1.id, &1.repository_id})
  end

  defp error(message), do: {:error, field: :entries, message: message}

  defp branches_shared?(entries) do
    repositories = Map.new(entries, &{&1.id, &1.repository_id})

    Enum.all?(entries, fn entry ->
      Enum.all?(
        entry.prerequisites,
        &(&1.clears_on != :branch or repositories[&1.item_id] == entry.repository_id)
      )
    end)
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
