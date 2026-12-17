defmodule Minions.Workflow.GeneralSettings do
  @moduledoc """
  Installation-wide preferences that fit no other settings tab, such as whether
  the minion logo animates. One row for the whole installation.
  """
  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer

  @fields [:animate_logo]
  @defaults %{animate_logo: true}

  postgres do
    table "general_settings"
    repo Minions.Repo
  end

  actions do
    defaults [:read]

    create :save do
      primary? true
      accept @fields
      upsert? true
      upsert_fields @fields
    end
  end

  attributes do
    attribute :name, :string,
      primary_key?: true,
      allow_nil?: false,
      default: "global",
      writable?: false

    attribute :animate_logo, :boolean, allow_nil?: false, default: true
  end

  def current do
    case Minions.Workflow.Store.find(__MODULE__, name: "global") do
      nil -> @defaults
      settings -> Map.take(settings, @fields)
    end
  end

  def animate_logo?, do: current().animate_logo

  def save(values) do
    with {:ok, _} <- Ash.create(__MODULE__, values, action: :save) do
      {:ok, current()}
    end
  end
end
