defmodule Minions.Workflow.Plan.QueueRow do
  @moduledoc """
  One item of `Minions.Workflow.Plan.Queue`: a ticket's change in one
  repository, its readiness, and the work item carrying it.
  """

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanQueueRow"
  end

  attributes do
    attribute :id, :uuid, public?: true, allow_nil?: false, primary_key?: true
    attribute :ticket_id, :uuid, public?: true, allow_nil?: false
    # Nil once the ticket is no longer tracked.
    attribute :identifier, :string, public?: true
    attribute :title, :string, public?: true
    attribute :url, :string, public?: true
    attribute :repository_id, :uuid, public?: true, allow_nil?: false
    # Nil once the repository is gone.
    attribute :repository, :string, public?: true
    attribute :depends_on, {:array, :uuid}, public?: true, allow_nil?: false, default: []

    attribute :state, :atom,
      public?: true,
      allow_nil?: false,
      constraints: [one_of: [:ready, :waiting, :done]]

    attribute :reason, :string, public?: true, allow_nil?: false

    # The ticket's work item in this repository, once there is one. Its status
    # is the item's status.
    attribute :work_item, Minions.Workflow.Plan.QueueWorkItem, public?: true
  end
end
