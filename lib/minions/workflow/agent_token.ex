defmodule Minions.Workflow.AgentToken do
  @moduledoc """
  A token a coordinator uses to read plans, claim steps and record evidence
  through `MinionsWeb.AgentPlanController`. Requests are checked against its hash. Its
  value is kept encrypted, to pass to skills; tokens from before that have none.
  `Minions.Workflow.AgentTokens` is the only writer.
  """

  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer,
    extensions: [AshCloak],
    authorizers: [Ash.Policy.Authorizer]

  postgres do
    table "agent_tokens"
    repo Minions.Repo

    references do
      reference :user, on_delete: :delete
    end
  end

  cloak do
    vault(Minions.Vault)
    attributes([:value])
  end

  actions do
    defaults [:read, :destroy, create: [:user_id, :name, :hash, :value, :expires_at]]

    update :touch do
      accept [:last_used_at]
    end
  end

  policies do
    policy action_type(:read) do
      authorize_if expr(user_id == ^actor(:id))
    end

    policy action_type([:create, :update, :destroy]) do
      forbid_if always()
    end
  end

  attributes do
    uuid_primary_key :id

    attribute :name, :string,
      allow_nil?: false,
      constraints: [trim?: true, min_length: 1, max_length: 60]

    attribute :hash, :binary, allow_nil?: false, sensitive?: true
    attribute :value, :string, sensitive?: true
    attribute :expires_at, :utc_datetime_usec, allow_nil?: false
    attribute :last_used_at, :utc_datetime_usec
    create_timestamp :inserted_at
  end

  relationships do
    belongs_to :user, Minions.Accounts.User, allow_nil?: false
  end

  identities do
    identity :hash, [:hash]
  end
end
