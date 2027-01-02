defmodule Minions.Repo.Migrations.AddAutoMode do
  @moduledoc """
  Saves each user's auto mode choice per harness, and each run's. Until now Claude
  and Antigravity ran in auto mode unless YOLO was on, so their past runs are marked as such.

  Generated with `mix ash.codegen add_auto_mode`, plus the update.
  """

  use Ecto.Migration

  def up do
    alter table(:users) do
      add(:auto_harnesses, {:array, :text}, null: false, default: ["claude", "antigravity"])
    end

    alter table(:action_runs) do
      add(:auto, :boolean, null: false, default: false)
    end

    execute("""
    UPDATE action_runs SET auto = true
    WHERE agent IN ('claude', 'antigravity') AND NOT yolo
    """)
  end

  def down do
    alter table(:action_runs) do
      remove(:auto)
    end

    alter table(:users) do
      remove(:auto_harnesses)
    end
  end
end
