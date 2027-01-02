defmodule Minions.Workflow.Plan.QueuePrerequisite do
  @moduledoc "A plan item's prerequisite and whether it's cleared, as `Minions.Workflow.Plan.Queue` reports it."

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanQueuePrerequisite"
  end

  attributes do
    attribute :item_id, :uuid, public?: true, allow_nil?: false

    attribute :clears_on, :atom,
      public?: true,
      allow_nil?: false,
      constraints: [one_of: [:branch, :merged, :beta, :production, :done]]

    attribute :met, :boolean, public?: true, allow_nil?: false
    # Someone cleared it by hand.
    attribute :cleared, :boolean, public?: true, allow_nil?: false
  end
end
