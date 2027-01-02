defmodule Minions.Workflow.Plan.QueueCheckout do
  @moduledoc """
  A plan item's checkout, as `Minions.Workflow.Plan.Queue` reports it: the one
  reserved for its work item, or else the one the plan names. Several items can
  share a checkout, and Ash gives rows with the same embedded id the same
  record, so what differs per item (`checkout_status`) is on the row.
  """

  use Ash.Resource, data_layer: :embedded, extensions: [AshTypescript.Resource]

  typescript do
    type_name "PlanQueueCheckout"
  end

  attributes do
    attribute :id, :uuid, public?: true, allow_nil?: false, primary_key?: true
    attribute :path, :string, public?: true, allow_nil?: false
    attribute :title, :string, public?: true
    # Nil for a folder without Git, which any repository can use.
    attribute :repository_id, :uuid, public?: true
  end
end
