defmodule Minions.Workflow.Plan.QueueClaim do
  @moduledoc "Who holds a plan item's work, as `Minions.Workflow.Plan.Queue` reports it."

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanQueueClaim"
  end

  attributes do
    attribute :holder, :string, public?: true, allow_nil?: false
    attribute :expires_at, :utc_datetime_usec, public?: true, allow_nil?: false
  end
end
