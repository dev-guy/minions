defmodule Minions.Agents.Notification do
  @moduledoc """
  One agent event in its owner's inbox: an approval request, a question asked
  mid-turn, or a finished turn waiting for the operator's next prompt. Ingestion stores only allowlisted
  metadata from the hook, plus the last lines of the agent's terminal when the
  event was saved. An item stays open until the operator closes it or a later event
  from the same launch makes it stale. Seeing an item and closing it are
  separate, and neither touches the terminal or the agent's approval.
  """

  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer,
    authorizers: [Ash.Policy.Authorizer],
    extensions: [AshTypescript.Resource]

  # The transport a hook reports. The inbox shows the run's harness instead.
  @providers ~w(codex claude_code antigravity)
  @kinds ~w(approval_requested question_asked response_finished)

  def providers, do: @providers
  def kinds, do: @kinds

  # The inbox names a terminal by its session's name, or, unnamed, by its run:
  # the harness label for a plain run, else the run's label or skill.
  @doc false
  def search_terminal_name(query, _context) do
    require Ash.Query

    case query |> Ash.Query.get_argument(:search) |> to_string() |> String.trim() do
      "" ->
        query

      search ->
        term = String.downcase(search)

        harnesses =
          for h <- Minions.Agents.Harnesses.all(),
              String.contains?(String.downcase(h.label), term),
              do: h.key

        Ash.Query.filter(
          query,
          contains(string_downcase(session.name), ^term) or
            (is_nil(session.name) and
               exists(
                 Minions.Agents.ActionRun,
                 session_id == parent(session_id) and
                   ((skill == "plain" and agent in ^harnesses) or
                      (skill != "plain" and
                         contains(
                           string_downcase(
                             fragment(
                               "COALESCE(NULLIF(? ->> 'label', ''), ?)",
                               inputs,
                               skill
                             )
                           ),
                           ^term
                         )))
               ))
        )
    end
  end

  postgres do
    table "agent_notifications"
    repo Minions.Repo

    identity_wheres_to_sql unique_provider_event: "provider_event_key IS NOT NULL"

    references do
      reference :owner, on_delete: :delete
      reference :session, on_delete: :nilify
    end

    custom_indexes do
      index [:owner_id, :kind, :closed_at]
    end
  end

  typescript do
    type_name "AgentNotification"
  end

  actions do
    defaults [:read]

    # Open items, read or not, oldest first. A finished turn in a closed
    # terminal waits on no one.
    read :needs_attention do
      filter expr(
               is_nil(closed_at) and
                 (kind == "approval_requested" or is_nil(session.closed_at))
             )

      prepare build(sort: [occurred_at: :asc, event_id: :asc])
    end

    # Everything not in Needs attention: dismissed, superseded, or a finished
    # turn whose terminal closed. Newest first by when the event happened.
    # Rows closed as "handled" before Dismiss was the only close count as
    # dismissed.
    read :history do
      # Matches the terminal's name as the inbox shows it, ignoring case.
      argument :search, :string, default: "", constraints: [max_length: 80]

      filter expr(
               not (is_nil(closed_at) and
                      (kind == "approval_requested" or is_nil(session.closed_at)))
             )

      prepare build(sort: [occurred_at: :desc, id: :desc])
      prepare &search_terminal_name/2

      pagination offset?: true,
                 countable: true,
                 default_limit: 10,
                 max_page_size: 50,
                 required?: false
    end

    # The drainer's insert. Not exposed to the browser.
    create :ingest do
      accept [
        :event_id,
        :schema_version,
        :provider,
        :kind,
        :launch_id,
        :provider_session_id,
        :provider_event_key,
        :tool_label,
        :occurred_at,
        :received_at,
        :session_id,
        :owner_id,
        :harness,
        :context
      ]
    end

    # The drainer's close, when a later event from the launch makes an item stale.
    update :supersede do
      change set_attribute(:close_reason, "superseded")
      change atomic_update(:closed_at, expr(now()))
    end

    update :mark_seen do
      require_atomic? false

      change fn changeset, _ ->
        if changeset.data.seen_at,
          do: changeset,
          else: Ash.Changeset.force_change_attribute(changeset, :seen_at, DateTime.utc_now())
      end
    end

    # Counts an open item as unread again. Closed items have nothing to read.
    update :mark_unread do
      validate absent(:closed_at), message: "this item is closed"
      change set_attribute(:seen_at, nil)
    end

    # Dismissing takes the item out of Needs attention; it sends nothing to the terminal.
    update :close do
      require_atomic? false

      change fn changeset, _ ->
        if changeset.data.closed_at do
          changeset
        else
          now = DateTime.utc_now()

          changeset
          |> Ash.Changeset.force_change_attribute(:closed_at, now)
          |> Ash.Changeset.force_change_attribute(:close_reason, "dismissed")
          |> Ash.Changeset.force_change_attribute(:seen_at, changeset.data.seen_at || now)
        end
      end
    end

    # Dismisses every read item in the actor's Needs attention, approval
    # requests included. Unread items stay. Returns how many it dismissed.
    action :dismiss_read, :integer do
      run fn _input, context ->
        require Ash.Query

        __MODULE__
        |> Ash.Query.for_read(:needs_attention, %{}, actor: context.actor)
        |> Ash.Query.filter(owner_id == ^context.actor.id and not is_nil(seen_at))
        |> Ash.bulk_update(:close, %{},
          actor: context.actor,
          strategy: [:stream],
          allow_stream_with: :full_read,
          return_records?: true,
          return_errors?: true
        )
        |> case do
          %Ash.BulkResult{status: :success, records: records} -> {:ok, length(records)}
          %Ash.BulkResult{errors: errors} -> {:error, errors}
        end
      end
    end

    # Retention, run by NotificationPurge. Not exposed to the browser.
    destroy :purge

    # The item arrived while its own terminal was on screen in a focused tab, so
    # the operator already saw it: it goes straight to History, read.
    update :close_seen_in_terminal do
      require_atomic? false

      change fn changeset, _ ->
        if changeset.data.closed_at do
          changeset
        else
          now = DateTime.utc_now()

          changeset
          |> Ash.Changeset.force_change_attribute(:closed_at, now)
          |> Ash.Changeset.force_change_attribute(:close_reason, "seen_in_terminal")
          |> Ash.Changeset.force_change_attribute(:seen_at, changeset.data.seen_at || now)
        end
      end
    end
  end

  policies do
    policy action([:ingest, :supersede, :purge]) do
      forbid_if always()
    end

    policy action(:dismiss_read) do
      authorize_if actor_present()
    end

    policy action_type([:read, :update]) do
      authorize_if expr(owner_id == ^actor(:id))
    end
  end

  attributes do
    uuid_primary_key :id, public?: true

    attribute :event_id, :uuid, allow_nil?: false, public?: true
    attribute :schema_version, :integer, allow_nil?: false, constraints: [min: 1]

    attribute :provider, :string,
      allow_nil?: false,
      public?: true,
      constraints: [match: ~r/^(codex|claude_code|antigravity)$/]

    # The launch's harness key, which the inbox chip shows. Stored rather than
    # mapped from provider, so two harnesses on one adapter stay apart.
    attribute :harness, :string,
      allow_nil?: false,
      public?: true,
      constraints: [match: ~r/^[a-z][a-z0-9_-]{0,39}$/]

    attribute :kind, :string,
      allow_nil?: false,
      public?: true,
      constraints: [match: ~r/^(approval_requested|question_asked|response_finished)$/]

    attribute :launch_id, :uuid, allow_nil?: false

    attribute :provider_session_id, :string,
      allow_nil?: false,
      constraints: [max_length: 200, match: ~r/^[A-Za-z0-9._:-]+$/]

    attribute :provider_event_key, :string,
      constraints: [max_length: 200, match: ~r/^[A-Za-z0-9._:-]+$/]

    attribute :tool_label, :string,
      public?: true,
      constraints: [max_length: 80, match: ~r/^[A-Za-z0-9._:-]+$/]

    # The last non-blank lines of the agent's terminal, read when the event was
    # saved. Nil when the terminal couldn't be read.
    attribute :context, :string,
      public?: true,
      constraints: [max_length: 6_000, trim?: false, allow_empty?: true]

    attribute :occurred_at, :utc_datetime_usec, allow_nil?: false, public?: true
    attribute :received_at, :utc_datetime_usec, allow_nil?: false, public?: true
    attribute :seen_at, :utc_datetime_usec, public?: true
    attribute :closed_at, :utc_datetime_usec, public?: true

    attribute :close_reason, :string,
      public?: true,
      constraints: [match: ~r/^(handled|dismissed|superseded|seen_in_terminal)$/]
  end

  relationships do
    belongs_to :session, Minions.Agents.Session, attribute_public?: true

    belongs_to :owner, Minions.Accounts.User,
      domain: Minions.Accounts,
      allow_nil?: false
  end

  identities do
    identity :unique_event_id, [:event_id]

    identity :unique_provider_event,
             [:provider, :launch_id, :provider_session_id, :kind, :provider_event_key],
             where: expr(not is_nil(provider_event_key))
  end
end
