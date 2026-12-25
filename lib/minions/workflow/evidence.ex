defmodule Minions.Workflow.Evidence do
  @moduledoc "A test of a work item at one commit in one environment, and how it went."

  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer

  postgres do
    table "workflow_evidence"
    repo Minions.Repo

    references do
      reference :work_item, on_delete: :delete
    end

    custom_indexes do
      index [:work_item_id]
    end
  end

  actions do
    defaults [:read, create: :*]
  end

  attributes do
    uuid_primary_key :id

    attribute :commit, :string,
      public?: true,
      allow_nil?: false,
      constraints: [match: ~r/\A[0-9a-f]{7,40}\z/]

    attribute :environment, :string,
      public?: true,
      allow_nil?: false,
      constraints: [trim?: true, min_length: 1, max_length: 50]

    attribute :result, :atom,
      public?: true,
      allow_nil?: false,
      constraints: [one_of: [:passed, :failed]]

    attribute :summary, :string, public?: true, constraints: [max_length: 2000]

    attribute :links, {:array, :string},
      public?: true,
      allow_nil?: false,
      default: [],
      constraints: [max_length: 10, items: [match: ~r/\Ahttps?:\/\/\S+\z/, max_length: 2000]]

    attribute :recorded_by, :string, public?: true, allow_nil?: false
    create_timestamp :inserted_at, public?: true
  end

  relationships do
    belongs_to :work_item, Minions.Workflow.WorkItem, allow_nil?: false, public?: true
  end
end
