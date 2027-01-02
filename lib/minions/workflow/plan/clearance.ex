defmodule Minions.Workflow.Plan.Clearance do
  @moduledoc """
  A prerequisite someone cleared by hand. It counts only while the item still
  waits for the same prerequisite at the same stage, so changing the stage asks
  again.
  """

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanClearance"
  end

  attributes do
    # The item that waits, and the one it waits for.
    attribute :item_id, :uuid, public?: true, allow_nil?: false
    attribute :prerequisite_id, :uuid, public?: true, allow_nil?: false

    attribute :clears_on, :atom,
      public?: true,
      allow_nil?: false,
      constraints: [one_of: [:branch, :merged, :beta, :production, :done]]
  end
end
