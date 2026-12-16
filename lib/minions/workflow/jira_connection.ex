defmodule Minions.Workflow.JiraConnection do
  @moduledoc "One verified Jira Cloud account per user and site. Tokens stay on the server."
  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer,
    extensions: [AshCloak],
    authorizers: [Ash.Policy.Authorizer]

  postgres do
    table "jira_connections"
    repo Minions.Repo
  end

  cloak do
    vault(Minions.Vault)
    attributes([:api_token])
  end

  actions do
    defaults [
      :read,
      :destroy,
      create: [:user_id, :ticket_system_id, :email, :api_token],
      update: [:email, :api_token]
    ]
  end

  policies do
    policy action_type([:read, :destroy]) do
      authorize_if expr(user_id == ^actor(:id))
    end

    policy action_type([:create, :update]) do
      forbid_if always()
    end
  end

  attributes do
    uuid_primary_key :id
    attribute :email, :string, allow_nil?: false
    attribute :api_token, :string, sensitive?: true, allow_nil?: false
    create_timestamp :inserted_at
    update_timestamp :updated_at
  end

  relationships do
    belongs_to :ticket_system, Minions.Workflow.TicketSystem, allow_nil?: false
    belongs_to :user, Minions.Accounts.User, allow_nil?: false
  end

  identities do
    identity :user_system, [:user_id, :ticket_system_id]
  end
end
