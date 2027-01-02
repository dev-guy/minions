defmodule Minions.Workflow.Claim do
  @moduledoc """
  A coordinator's hold on a ticket's change in one repository, so no other
  starts the same step. It covers the work rather than a plan's row, because
  several plans can list the same work. An expired one counts as free.
  """

  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer

  postgres do
    table "workflow_claims"
    repo Minions.Repo

    references do
      reference :ticket, on_delete: :delete
      reference :repository, on_delete: :delete
      reference :agent_token, on_delete: :delete
    end
  end

  actions do
    defaults [:read, :destroy, create: :*, update: :*]
  end

  attributes do
    uuid_primary_key :id

    # What the coordinator calls itself, such as its session's name.
    attribute :holder, :string,
      public?: true,
      allow_nil?: false,
      constraints: [trim?: true, min_length: 1, max_length: 100]

    attribute :expires_at, :utc_datetime_usec, public?: true, allow_nil?: false
    create_timestamp :inserted_at
  end

  relationships do
    belongs_to :ticket, Minions.Workflow.Ticket, allow_nil?: false, public?: true
    belongs_to :repository, Minions.Workflow.Repository, allow_nil?: false, public?: true
    belongs_to :agent_token, Minions.Workflow.AgentToken, allow_nil?: false, public?: true
  end

  identities do
    identity :work, [:ticket_id, :repository_id]
  end
end
