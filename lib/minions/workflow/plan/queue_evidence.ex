defmodule Minions.Workflow.Plan.QueueEvidence do
  @moduledoc "The latest test in one environment, as `Minions.Workflow.Plan.Queue` reports it."

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanQueueEvidence"
  end

  attributes do
    attribute :commit, :string, public?: true, allow_nil?: false
    attribute :environment, :string, public?: true, allow_nil?: false

    attribute :result, :atom,
      public?: true,
      allow_nil?: false,
      constraints: [one_of: [:passed, :failed]]

    attribute :summary, :string, public?: true
    attribute :links, {:array, :string}, public?: true, allow_nil?: false, default: []
    attribute :recorded_by, :string, public?: true, allow_nil?: false
    attribute :recorded_at, :utc_datetime_usec, public?: true, allow_nil?: false

    # Whether the commit is still the pull request's head. Nil without a pull
    # request to compare with.
    attribute :current, :boolean, public?: true
  end
end
