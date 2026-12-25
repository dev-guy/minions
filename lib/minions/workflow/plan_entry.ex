defmodule Minions.Workflow.PlanEntry do
  @moduledoc """
  One plan item: a ticket's change in one repository, the checkout planned for
  it, and the items in the same plan it waits for. A ticket that changes several repositories has one
  item per repository.
  """

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanEntry"
  end

  attributes do
    # Chosen by the client, so a new item can be named as a prerequisite before
    # the plan is saved.
    attribute :id, :uuid, public?: true, allow_nil?: false, primary_key?: true
    attribute :ticket_id, :uuid, public?: true, allow_nil?: false
    attribute :repository_id, :uuid, public?: true, allow_nil?: false

    # Where the change is planned to be made: one of the repository's
    # checkouts, or a folder without Git, which any repository can use. Naming
    # it here reserves nothing.
    attribute :checkout_id, :uuid, public?: true

    # Other items in the same plan.
    attribute :prerequisites, {:array, Minions.Workflow.PlanPrerequisite},
      public?: true,
      allow_nil?: false,
      default: [],
      constraints: [max_length: 100]

    # Someone looked for prerequisites, so an empty list means there are none.
    attribute :prerequisites_checked, :boolean, public?: true, allow_nil?: false, default: false

    # Items suggested as prerequisites that someone said aren't.
    attribute :dismissed, {:array, :uuid},
      public?: true,
      allow_nil?: false,
      default: [],
      constraints: [max_length: 100]
  end
end
