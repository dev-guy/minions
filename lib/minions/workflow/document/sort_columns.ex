defmodule Minions.Workflow.Document.SortColumns do
  @moduledoc """
  Sorts documents by the columns in the `sort` argument, in precedence order.
  The default order, newest first, breaks ties.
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
      Enum.uniq_by(sorts ++ [inserted_at: :desc, id: :desc], &elem(&1, 0))
    )
  end

  defp column_sort("title"), do: [title_key: :asc]
  defp column_sort("-title"), do: [title_key: :desc]
  defp column_sort("type"), do: [type: :asc]
  defp column_sort("-type"), do: [type: :desc]
  defp column_sort("inserted_at"), do: [inserted_at: :asc]
  defp column_sort("-inserted_at"), do: [inserted_at: :desc]
  defp column_sort("modified_at"), do: [modified_at: :asc]
  defp column_sort("-modified_at"), do: [modified_at: :desc]
  # Preparations run even when an argument failed validation, which then
  # rejects the query.
  defp column_sort(_unknown), do: []
end
