defmodule Minions.Workflow.Plan.Prerequisites do
  @moduledoc "The prerequisite graph of a plan's items, and what clears a prerequisite."

  @started ~w(new ready in_development)

  @doc "Each item's id with the ids of the items it waits for."
  def graph(entries),
    do: Map.new(entries, &{&1.id, Enum.map(&1.prerequisites, fn p -> p.item_id end)})

  @doc "Whether following prerequisites from `from` leads to `target`."
  def reaches?(graph, from, target),
    do: search(Map.get(graph, from, []), target, graph, MapSet.new())

  defp search([], _target, _graph, _seen), do: false
  defp search([target | _], target, _graph, _seen), do: true

  defp search([id | rest], target, graph, seen) do
    if id in seen,
      do: search(rest, target, graph, seen),
      else: search(Map.get(graph, id, []) ++ rest, target, graph, MapSet.put(seen, id))
  end

  @doc """
  Whether a work item has reached the stage a prerequisite waits for.
  `pr_state` is its pull request's state on GitHub, or nil without one. A beta
  deployment doesn't imply a merge, because a release branch can go there first.
  """
  def met?(_clears_on, nil, _pr_state), do: false
  def met?(_clears_on, %{status: "done"}, _pr_state), do: true
  def met?(:done, _item, _pr_state), do: false
  def met?(:production, item, _pr_state), do: item.deployed_to == "production"
  def met?(:beta, item, _pr_state), do: item.deployed_to in ["beta", "production"]

  def met?(:merged, item, pr_state),
    do: item.status == "merged" or pr_state == "MERGED" or item.deployed_to == "production"

  def met?(:branch, item, pr_state) do
    met?(:merged, item, pr_state) or
      (is_binary(item.branch) and (pr_state == "OPEN" or item.status not in @started))
  end
end
