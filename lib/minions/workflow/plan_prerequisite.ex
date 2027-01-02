defmodule Minions.Workflow.PlanPrerequisite do
  @moduledoc """
  An item another plan item waits for, and what clears it. `clears_on` is the
  earliest stage that counts, so anything later clears it too:

    * `:branch` - the item's branch is ready to build on (same repository only)
    * `:merged` - its pull request is merged
    * `:beta` or `:production` - someone confirmed it's deployed there
    * `:done` - its work item is Done
  """

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanPrerequisite"
  end

  attributes do
    attribute :item_id, :uuid, public?: true, allow_nil?: false

    attribute :clears_on, :atom,
      public?: true,
      allow_nil?: false,
      default: :merged,
      constraints: [one_of: [:branch, :merged, :beta, :production, :done]]
  end
end
