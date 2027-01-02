defmodule Minions.Workflow.Plan do
  @moduledoc """
  A named, ordered selection of plan items, each a tracked ticket's change in
  one repository, optionally for Linear cycles.
  Each team numbers its own cycles, so a plan names one cycle per team. Execution state lives on work items; `queue` only
  reports it and never reserves or starts anything.
  """

  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer,
    authorizers: [Ash.Policy.Authorizer],
    extensions: [AshTypescript.Resource]

  postgres do
    table "workflow_plans"
    repo Minions.Repo
  end

  typescript do
    type_name "Plan"
  end

  actions do
    defaults [:read]

    # Active plans first, each group newest first, unless `sort` says otherwise.
    # The Plans table reads it a page at a time.
    read :list do
      # Text anywhere in the name, in any case.
      argument :name, :string, allow_nil?: true
      argument :active, :boolean, allow_nil?: true

      # Keeps plans with an item for one of this work item's tickets.
      argument :work_item_id, :uuid, allow_nil?: true

      # Columns in precedence order; a leading "-" sorts that column descending.
      argument :sort, {:array, :string},
        default: [],
        constraints: [max_length: 3, items: [match: ~r/^-?(name|status|inserted_at)$/]]

      filter expr(
               is_nil(^arg(:name)) or
                 contains(string_downcase(name), string_downcase(^arg(:name)))
             )

      filter expr(is_nil(^arg(:active)) or active == ^arg(:active))

      prepare {Minions.Workflow.Plan.ForWorkItem, []}
      prepare {Minions.Workflow.Plan.SortColumns, []}

      pagination offset?: true,
                 keyset?: false,
                 required?: false,
                 max_page_size: 25,
                 countable: true
    end

    create :create do
      primary? true
      accept [:name, :cycles]
      change {Minions.Workflow.Plan.UniqueCycles, []}
    end

    # Separate from :configure so changing cycles doesn't refuse an open edit.
    update :set_cycles do
      accept [:cycles]
      require_atomic? false
      change {Minions.Workflow.Plan.UniqueCycles, []}
    end

    # Separate from :configure so renaming doesn't refuse an open edit.
    update :rename do
      accept [:name]
    end

    # An inactive plan is finished or parked: it stays readable but is listed
    # after the active ones.
    update :set_active do
      accept [:active]
    end

    # Separate from :configure so clearing from the queue doesn't refuse an open
    # edit.
    update :clear_prerequisite do
      accept []
      argument :item_id, :uuid, allow_nil?: false
      argument :prerequisite_id, :uuid, allow_nil?: false
      argument :cleared, :boolean, allow_nil?: false, default: true
      require_atomic? false
      change get_and_lock_for_update()
      change {Minions.Workflow.Plan.SetClearance, []}
    end

    update :configure do
      accept [:entries]
      argument :version, :integer, allow_nil?: false
      # The entries check reads tickets and the plan's current entries.
      require_atomic? false

      validate {Minions.Workflow.Plan.ExpectedVersion, []}
      validate {Minions.Workflow.Plan.ValidEntries, []}, before_action?: true
      change optimistic_lock(:version)
    end
  end

  policies do
    policy always() do
      authorize_if actor_present()
    end
  end

  attributes do
    uuid_primary_key :id, public?: true

    attribute :name, :string,
      public?: true,
      allow_nil?: false,
      constraints: [trim?: true, min_length: 1, max_length: 100]

    # "PROJ · Cycle 42": a team key and a cycle name matching Ticket.cycle. A
    # name without a team matches that cycle name on every team. Any name is
    # allowed so a plan can name a cycle before minions syncs a ticket in it.
    attribute :cycles, {:array, :string},
      public?: true,
      allow_nil?: false,
      default: [],
      constraints: [max_length: 20, items: [trim?: true, min_length: 1, max_length: 100]]

    attribute :entries, {:array, Minions.Workflow.PlanEntry},
      public?: true,
      allow_nil?: false,
      default: [],
      constraints: [max_length: 100]

    # Prerequisites cleared by hand.
    attribute :clearances, {:array, Minions.Workflow.Plan.Clearance},
      public?: true,
      allow_nil?: false,
      default: []

    attribute :active, :boolean, public?: true, allow_nil?: false, default: true

    attribute :version, :integer, public?: true, allow_nil?: false, default: 1

    create_timestamp :inserted_at, public?: true
    update_timestamp :updated_at, public?: true
  end

  calculations do
    calculate :queue, {:array, Minions.Workflow.Plan.QueueRow}, Minions.Workflow.Plan.Queue,
      public?: true,
      filterable?: false,
      sortable?: false

    calculate :tickets,
              {:array, Minions.Workflow.Plan.TicketSummary},
              Minions.Workflow.Plan.Tickets,
              public?: true,
              filterable?: false,
              sortable?: false

    calculate :unplanned,
              {:array, Minions.Workflow.Plan.TicketSummary},
              Minions.Workflow.Plan.Unplanned,
              public?: true,
              filterable?: false,
              sortable?: false
  end
end
