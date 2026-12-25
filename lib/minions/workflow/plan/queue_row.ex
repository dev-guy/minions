defmodule Minions.Workflow.Plan.QueueRow do
  @moduledoc """
  One item of `Minions.Workflow.Plan.Queue`: a ticket's change in one
  repository, its checkout and readiness, and the work item carrying it.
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
    # The checkout the plan names. `checkout` is the one to show: the work
    # item's reserved checkout replaces the planned one.
    attribute :checkout_id, :uuid, public?: true
    attribute :checkout, Minions.Workflow.Plan.QueueCheckout, public?: true

    # reserved: for this item's work item; the rest describe a planned one.
    # in_use: reserved for other work. unavailable: removed or missing on disk.
    # other_repository: it became a checkout of another repository.
    attribute :checkout_status, :atom,
      public?: true,
      constraints: [one_of: [:reserved, :planned, :in_use, :unavailable, :other_repository]]

    attribute :prerequisites, {:array, Minions.Workflow.Plan.QueuePrerequisite},
      public?: true,
      allow_nil?: false,
      default: []

    attribute :prerequisites_checked, :boolean, public?: true, allow_nil?: false, default: false
    attribute :dismissed, {:array, :uuid}, public?: true, allow_nil?: false, default: []

    # Items that may be missing from `prerequisites`.
    attribute :suggestions, {:array, Minions.Workflow.Plan.QueueSuggestion},
      public?: true,
      allow_nil?: false,
      default: []

    # The unexpired claim on this work, if any.
    attribute :claim, Minions.Workflow.Plan.QueueClaim, public?: true

    # What a person authorized for the ticket.
    attribute :approvals, {:array, Minions.Workflow.Plan.QueueApproval},
      public?: true,
      allow_nil?: false,
      default: []

    # The latest test in each environment.
    attribute :evidence, {:array, Minions.Workflow.Plan.QueueEvidence},
      public?: true,
      allow_nil?: false,
      default: []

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
