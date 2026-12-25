defmodule Minions.Repo.Migrations.UserAnimateLogo do
  @moduledoc """
  Moves the Minion animations choice from the installation to each user, who
  starts with the installation's choice. It was the only general setting, so
  that table goes.
  """

  use Ecto.Migration

  def up do
    alter table(:users) do
      add(:animate_logo, :boolean, null: false, default: true)
    end

    execute("UPDATE users SET animate_logo = g.animate_logo FROM general_settings g")

    drop(table(:general_settings))
  end

  # The installation's choice returns to its default.
  def down do
    create table(:general_settings, primary_key: false) do
      add(:name, :text, null: false, default: "global", primary_key: true)
      add(:animate_logo, :boolean, null: false, default: true)
    end

    alter table(:users) do
      remove(:animate_logo)
    end
  end
end
