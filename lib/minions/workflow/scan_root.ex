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
      # Text anywhere in the path, in any case.
      argument :name, :string, allow_nil?: true
      # True keeps directories with an open session in the folder itself; false
      # keeps the rest.
      argument :has_session, :boolean, allow_nil?: true
      # Directories sort by path, A to Z unless this is true.
      argument :descending, :boolean, allow_nil?: false, default: false

      filter expr(
               is_nil(^arg(:name)) or
                 contains(string_downcase(path), string_downcase(^arg(:name)))
             )

      filter expr(
               is_nil(^arg(:has_session)) or
                 ^arg(:has_session) ==
                   exists(
                     Minions.Workflow.Checkout,
                     path == parent(path) and has_open_session
                   )
             )

      prepare fn query, _context ->
        direction = if Ash.Query.get_argument(query, :descending), do: :desc, else: :asc
        Ash.Query.sort(query, path: direction, id: :asc)
      end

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
