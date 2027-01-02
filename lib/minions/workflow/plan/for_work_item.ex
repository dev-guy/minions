defmodule Minions.Workflow.Plan.ForWorkItem do
  @moduledoc """
  Keeps the plans with an item for any of a work item's tickets, its own or an
  additional one, when the `work_item_id` argument is set.
  """

  use Ash.Resource.Preparation

  require Ash.Query

  alias Minions.Workflow.Ticket

  @impl true
  def prepare(query, _opts, context) do
    case Ash.Query.get_argument(query, :work_item_id) do
      nil -> query
      id -> Ash.Query.before_action(query, &filter_plans(&1, id, context))
    end
  end

  defp filter_plans(query, work_item_id, context) do
    ticket_ids =
      Ticket
      |> Ash.Query.filter(
        exists(work_items, id == ^work_item_id) or
          exists(additional_work_items, id == ^work_item_id)
      )
      |> Ash.Query.select([:id])
      |> Ash.read!(Ash.Context.to_opts(context))
      |> Enum.map(& &1.id)

    Ash.Query.filter(
      query,
      fragment(
        "EXISTS (SELECT 1 FROM unnest(?) AS entry WHERE entry->>'ticket_id' = ANY(?))",
        entries,
        ^ticket_ids
      )
    )
  end
end
