defmodule Minions.Workflow.Checkout do
  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer,
    extensions: [AshTypescript.Resource]

  postgres do
    table "checkouts"
    repo Minions.Repo
  end

  typescript do
    type_name "Checkout"
  end

  actions do
    defaults [:read, :destroy, create: :*, update: :*]

    read :removed_page do
      filter expr(not is_nil(removed_at))
      prepare build(sort: [path: :asc, id: :asc])

      pagination offset?: true,
                 keyset?: false,
                 required?: true,
                 max_page_size: 25,
                 countable: true
    end
  end

  changes do
    change Minions.Workflow.Checkout.BranchPullRequest, on: [:update]
  end

  attributes do
    uuid_primary_key :id
    attribute :pr_url, :string, public?: true
    attribute :pr_number, :integer, public?: true
    attribute :pr_title, :string, public?: true
    attribute :pr_body, :string, public?: true, constraints: [allow_empty?: true, trim?: false]
    attribute :pr_state, :string, public?: true
    attribute :pr_draft, :boolean, public?: true
    attribute :pr_review_decision, :string, public?: true
    attribute :pr_approvals, {:array, :map}, public?: true, allow_nil?: false, default: []
    attribute :pr_approval_synced_at, :utc_datetime_usec, public?: true
    attribute :pr_error, :string, public?: true
    # The PR the user chose for this branch when several match it.
    attribute :pr_choice, :integer, public?: true
    attribute :title, :string, public?: true, constraints: [min_length: 1, max_length: 120]
    # The operator's note on the checkout, shown with its sessions. Quill Delta
    # JSON, or plain text from before comments were rich text. The editor limits
    # the text to 5,000 characters; formatting adds the rest.
    attribute :comment, :string, public?: true, constraints: [max_length: 50_000]
    attribute :path, :string, public?: true, allow_nil?: false
    attribute :kind, :string, public?: true, allow_nil?: false
    attribute :branch, :string, public?: true, allow_nil?: true
    attribute :dirty, :boolean, public?: true, allow_nil?: false, default: false
    # Commits on HEAD that no remote branch contains.
    attribute :local_commits, :integer,
      public?: true,
      allow_nil?: false,
      default: 0,
      constraints: [min: 0]

    # The branch tracks a remote branch that no longer exists, e.g. deleted after its PR merged.
    attribute :upstream_gone, :boolean, public?: true, allow_nil?: false, default: false

    attribute :available, :boolean, public?: true, allow_nil?: false, default: true
    attribute :error, :string, public?: true, allow_nil?: true
    attribute :last_terminal_used_at, :utc_datetime_usec, public?: true
    attribute :observed_at, :utc_datetime_usec, public?: true, allow_nil?: true
    attribute :removed_at, :utc_datetime_usec, public?: true
    create_timestamp :inserted_at, public?: true
    update_timestamp :updated_at, public?: true
  end

  relationships do
    belongs_to :repository, Minions.Workflow.Repository, public?: true
    has_many :agent_sessions, Minions.Agents.Session
    has_many :shell_sessions, Minions.Agents.ShellSession
  end

  calculations do
    calculate :has_git, :boolean, Minions.Workflow.Checkout.HasGit,
      public?: true,
      allow_nil?: false,
      filterable?: false,
      sortable?: false

    # Whether any account has an open agent session or shell here. The Sessions
    # filters on every page use it.
    calculate :has_open_session,
              :boolean,
              expr(
                exists(agent_sessions, is_nil(closed_at)) or
                  exists(shell_sessions, is_nil(closed_at))
              )

    calculate :checkout_sort_name,
              :string,
              expr(
                string_downcase(
                  fragment("COALESCE(?, substring(rtrim(?, '/') from '[^/]+$'))", title, path)
                )
              )
  end

  identities do
    identity :path, [:path]
  end
end
