defmodule Minions.Workflow.TicketApproval do
  @moduledoc """
  A step a person authorized for a ticket. Nothing reads or writes these any
  more; the resource stays so the table and its rows are kept.
  """

  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer

  postgres do
    table "ticket_approvals"
    repo Minions.Repo

    references do
      reference :ticket, on_delete: :delete
    end
  end

  actions do
    defaults [:read, :destroy, create: :*]
  end

  attributes do
    uuid_primary_key :id

    attribute :step, :atom,
      public?: true,
      allow_nil?: false,
      constraints: [one_of: [:implement, :push, :request_review, :deploy_beta]]

    attribute :granted_by, :string, public?: true, allow_nil?: false
    create_timestamp :inserted_at, public?: true
  end

  relationships do
    belongs_to :ticket, Minions.Workflow.Ticket, allow_nil?: false, public?: true
  end

  identities do
    identity :step, [:ticket_id, :step]
  end
end
