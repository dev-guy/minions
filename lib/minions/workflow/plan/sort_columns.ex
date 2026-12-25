defmodule Minions.Workflow.Plan.SortColumns do
  @moduledoc """
  Sorts plans by the columns in the `sort` argument, in precedence order. The
  default order, active plans first and newest first, breaks ties.
  """

  use Ash.Resource.Preparation

  @impl true
  def prepare(query, _opts, _context) do
    sorts =
      query
      |> Ash.Query.get_argument(:sort)
      |> List.wrap()
      |> Enum.flat_map(&column_sort/1)

    # Keeps the first sort of each field.
    Ash.Query.sort(
      query,
      Enum.uniq_by(sorts ++ [active: :desc, inserted_at: :desc, id: :asc], &elem(&1, 0))
    )
  end

  defp column_sort("name"), do: [name: :asc]
  defp column_sort("-name"), do: [name: :desc]
  # By label: Active comes before Inactive, and true sorts after false.
  defp column_sort("status"), do: [active: :desc]
  defp column_sort("-status"), do: [active: :asc]
  defp column_sort("inserted_at"), do: [inserted_at: :asc]
  defp column_sort("-inserted_at"), do: [inserted_at: :desc]
  # Preparations run even when an argument failed validation, which then
  # rejects the query.
  defp column_sort(_unknown), do: []
end
