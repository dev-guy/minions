defmodule Minions.Workflow.Plan.SetClearance do
  @moduledoc """
  Clears one prerequisite by hand, or takes that back, and drops clearances the
  plan no longer has a prerequisite for. Runs on the locked row, so clearing two
  at once keeps both.
  """

  use Ash.Resource.Change

  alias Minions.Workflow.Plan.Clearance

  @impl true
  def change(changeset, _opts, _context) do
    Ash.Changeset.before_action(changeset, fn changeset ->
      item_id = Ash.Changeset.get_argument(changeset, :item_id)
      prerequisite_id = Ash.Changeset.get_argument(changeset, :prerequisite_id)
      plan = changeset.data

      current =
        for entry <- plan.entries,
            p <- entry.prerequisites,
            do: {entry.id, p.item_id, p.clears_on}

      case Enum.find(current, &match?({^item_id, ^prerequisite_id, _}, &1)) do
        nil ->
          Ash.Changeset.add_error(changeset,
            field: :prerequisite_id,
            message: "This prerequisite was removed from the plan. Reload it."
          )

        target ->
          kept =
            plan.clearances
            |> Enum.map(&{&1.item_id, &1.prerequisite_id, &1.clears_on})
            |> Enum.filter(&(&1 in current and &1 != target))

          cleared =
            if Ash.Changeset.get_argument(changeset, :cleared), do: [target | kept], else: kept

          Ash.Changeset.force_change_attribute(
            changeset,
            :clearances,
            Enum.map(cleared, fn {item, prerequisite, clears_on} ->
              %Clearance{item_id: item, prerequisite_id: prerequisite, clears_on: clears_on}
            end)
          )
      end
    end)
  end
end
