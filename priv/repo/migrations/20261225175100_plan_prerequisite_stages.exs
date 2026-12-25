defmodule Minions.Repo.Migrations.PlanPrerequisiteStages do
  @moduledoc """
  Plan entries' `depends_on` ids become `prerequisites` that name the stage that
  clears them. Existing ones waited for production, so they still do.
  """

  use Ecto.Migration

  def up do
    each_plan(fn entry ->
      {ids, entry} = Map.pop(entry, "depends_on")

      Map.put_new(
        entry,
        "prerequisites",
        Enum.map(ids || [], &%{item_id: &1, clears_on: "production"})
      )
    end)
  end

  def down do
    each_plan(fn entry ->
      {prerequisites, entry} = Map.pop(entry, "prerequisites")

      entry
      |> Map.drop(["prerequisites_checked", "dismissed"])
      |> Map.put("depends_on", Enum.map(prerequisites || [], & &1["item_id"]))
    end)
  end

  defp each_plan(fun) do
    # Runs what an earlier migration in the same batch queued.
    flush()
    %{rows: rows} = repo().query!("SELECT id, entries FROM workflow_plans")

    for [id, entries] <- rows do
      repo().query!("UPDATE workflow_plans SET entries = $1 WHERE id = $2", [
        Enum.map(entries || [], fun),
        id
      ])
    end
  end
end
