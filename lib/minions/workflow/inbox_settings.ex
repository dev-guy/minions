defmodule Minions.Workflow.InboxSettings do
  @moduledoc """
  How long the agent notification inbox keeps items, and how often the purge
  that enforces it runs. One row for the whole installation.
  """
  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer

  @fields [:purge_interval_hours, :retention_days]
  @defaults %{purge_interval_hours: 24, retention_days: 60}

  postgres do
    table "inbox_settings"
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

    # The purge's own bookkeeping, kept apart from what the operator saves.
    create :record_purge do
      accept [:last_purged_at]
      upsert? true
      upsert_fields [:last_purged_at]
    end
  end

  attributes do
    attribute :name, :string,
      primary_key?: true,
      allow_nil?: false,
      default: "global",
      writable?: false

    attribute :purge_interval_hours, :integer,
      allow_nil?: false,
      default: 24,
      constraints: [min: 1, max: 168]

    attribute :retention_days, :integer,
      allow_nil?: false,
      default: 60,
      constraints: [min: 1, max: 3650]

    attribute :last_purged_at, :utc_datetime_usec
  end

  def current do
    case Minions.Workflow.Store.find(__MODULE__, name: "global") do
      nil -> Map.put(@defaults, :last_purged_at, nil)
      settings -> Map.take(settings, [:last_purged_at | @fields])
    end
  end

  def save(values) do
    with {:ok, _} <- Ash.create(__MODULE__, values, action: :save) do
      {:ok, current()}
    end
  end

  def record_purge(at) do
    Ash.create!(__MODULE__, %{last_purged_at: at}, action: :record_purge)
    :ok
  end
end
