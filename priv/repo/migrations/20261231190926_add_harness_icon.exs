defmodule Minions.Repo.Migrations.AddHarnessIcon do
  @moduledoc """
  Gives each harness an icon for its session tabs. The rows seeded so far take the
  one named after their adapter; a later one starts as a terminal.

  Generated with `mix ash.codegen add_harness_icon`, plus the update.
  """

  use Ecto.Migration

  def up do
    alter table(:harnesses) do
      add(:icon, :text, null: false, default: "terminal")
    end

    execute("""
    UPDATE harnesses SET icon = adapter
    WHERE adapter IN ('claude', 'codex', 'antigravity')
    """)
  end

  def down do
    alter table(:harnesses) do
      remove(:icon)
    end
  end
end
