defmodule Minions.Workflow.TicketSystem do
  @moduledoc """
  The source of a ticket. Scope is the Linear workspace, Jira hostname or
  GitHub owner/repository. Credentials are separate from this shared identity.
  """
  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer,
    extensions: [AshTypescript.Resource]

  postgres do
    table "ticket_systems"
    repo Minions.Repo
  end

  typescript do
    type_name "TicketSystem"
  end

  # The migration assigns all pre-existing tickets to this installation's Linear workspace.
  def linear_id, do: "00000000-0000-4000-8000-000000000001"

  # The caller serializes registration with other workflow writes.
  def register(provider, scope) when provider in ["jira", "github"] do
    key = [provider: provider, scope: scope]

    Minions.Workflow.Store.find(__MODULE__, key) ||
      Minions.Workflow.Store.create(__MODULE__, Map.new(key))
  end

  # Keep identifiers unambiguous in existing routes, branches and work items.
  def identifier(%{provider: "jira", scope: site}, key),
    do: String.replace_suffix(site, ".atlassian.net", "") <> "/" <> key

  def identifier(%{provider: "github", scope: repo}, number), do: repo <> "#" <> number
  def identifier(%{provider: "linear"}, key), do: key

  def url(%{provider: "jira", scope: site}, key), do: "https://#{site}/browse/#{key}"

  def url(%{provider: "github", scope: repo}, number),
    do: "https://github.com/#{repo}/issues/#{number}"

  def url(%{provider: "linear", scope: nil}, _key), do: nil
  def url(%{provider: "linear", scope: slug}, key), do: "https://linear.app/#{slug}/issue/#{key}"

  actions do
    defaults [:read, create: [:provider, :scope], update: [:scope, :enabled]]
  end

  attributes do
    uuid_primary_key :id, public?: true

    attribute :provider, :string,
      public?: true,
      allow_nil?: false,
      constraints: [match: ~r/\A(linear|jira|github)\z/]

    attribute :enabled, :boolean, public?: true, allow_nil?: false, default: true
    attribute :scope, :string, public?: true
  end

  identities do
    identity :provider_scope, [:provider, :scope]
  end
end
