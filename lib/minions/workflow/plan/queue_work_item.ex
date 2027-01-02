defmodule Minions.Workflow.Plan.QueueWorkItem do
  @moduledoc "The work item carrying a plan item, as `Minions.Workflow.Plan.Queue` reports it."

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanQueueWorkItem"
  end

  attributes do
    attribute :id, :uuid, public?: true, allow_nil?: false, primary_key?: true
    attribute :branch, :string, public?: true
    attribute :status, :string, public?: true, allow_nil?: false
    attribute :testing, :string, public?: true, allow_nil?: false
    attribute :next_step, :string, public?: true
    # "beta" or "production", as last confirmed by someone.
    attribute :deployed_to, :string, public?: true
    # The checkout reserved for this work item, if any.
    attribute :checkout_id, :uuid, public?: true
  end
end
