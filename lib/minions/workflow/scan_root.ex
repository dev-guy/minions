defmodule Minions.Workflow.ScanRoot do
  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer,
    extensions: [AshTypescript.Resource]

  postgres do
    table "scan_roots"
    repo Minions.Repo
  end

  typescript do
    type_name "ScanRoot"
  end

  actions do
    defaults [:read, :destroy, create: :*, update: :*]

    # The Directories table, a page at a time.
    read :page do
      prepare build(sort: [path: :asc, id: :asc])

      pagination offset?: true,
                 keyset?: false,
                 required?: true,
                 max_page_size: 25,
                 countable: true
    end
  end

  attributes do
    uuid_primary_key :id
    attribute :path, :string, public?: true, allow_nil?: false
    attribute :enabled, :boolean, public?: true, allow_nil?: false, default: true
    # Whether scans look for Git repositories beneath it. Sessions can start in
    # the directory, and in known checkouts beneath it, either way.
    attribute :scan, :boolean, public?: true, allow_nil?: false, default: true
    attribute :error, :string, public?: true, allow_nil?: true
    attribute :scanned_at, :utc_datetime_usec, public?: true, allow_nil?: true
    create_timestamp :inserted_at, public?: true
    update_timestamp :updated_at, public?: true
  end

  identities do
    identity :path, [:path]
  end
end
