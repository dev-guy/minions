defmodule Minions.Workflow.Plan.QueueApproval do
  @moduledoc "A step authorized for a plan item's ticket, as `Minions.Workflow.Plan.Queue` reports it."

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanQueueApproval"
  end

  attributes do
    attribute :step, :atom,
      public?: true,
      allow_nil?: false,
      constraints: [one_of: [:implement, :push, :request_review, :deploy_beta]]

    attribute :granted_by, :string, public?: true, allow_nil?: false
    attribute :granted_at, :utc_datetime_usec, public?: true, allow_nil?: false
  end
end
