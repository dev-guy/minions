defmodule Minions.Workflow.Plan.QueueSuggestion do
  @moduledoc "An item that may be a missing prerequisite, from `Minions.Workflow.Plan.Suggestions`."

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanQueueSuggestion"
  end

  attributes do
    attribute :item_id, :uuid, public?: true, allow_nil?: false

    # blocked_by: Linear says so. mentioned: the ticket's text names the other.
    attribute :source, :atom,
      public?: true,
      allow_nil?: false,
      constraints: [one_of: [:blocked_by, :mentioned]]
  end
end
