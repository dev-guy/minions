defmodule Minions.Agents.SessionTable do
  @moduledoc "Filters and orders live and resumable tmux sessions before paging."

  alias Minions.Agents.Harnesses
  alias Minions.DashboardTables, as: Tables
  alias Minions.Workflow.CheckoutTable

  @fields ~w(user checkout ticket pullRequest branch terminal session socket status command lastUsed checkoutLastUsed)a

  def context(actor), do: CheckoutTable.session_context(actor)

  def terminal_name(%{skill: "plain", agent: agent}), do: Harnesses.label(agent)
  def terminal_name(%{skill: skill, inputs: inputs}), do: inputs["label"] || skill
  def terminal_name(nil), do: nil

  def live(params, actor, listing) do
    offset = Tables.offset(params)

    {version, %{listing: listing, context: context}} =
      Tables.snapshot(:tmux, actor, params, fn ->
        %{listing: listing.(), context: context(actor)}
      end)

    filters = filters(params)

    rows =
      listing.sessions |> Stream.map(&project(&1, context)) |> Enum.filter(&matches?(&1, filters))

    rows
    |> sort(Tables.sorts(params, @fields))
    |> Tables.page(
      offset,
      %{
        snapshot: version,
        total: length(listing.sessions),
        active: Enum.any?(listing.sessions, &(&1.status == "Running")),
        unavailable_servers: listing.unavailable_servers
      },
      & &1.session
    )
  end

  def closed(params, actor, sessions) do
    offset = Tables.offset(params)
    filters = filters(params)
    context = context(actor)

    matches =
      sessions |> Stream.map(&project(&1, context)) |> Stream.filter(&matches?(&1, filters))

    case Tables.sorts(params, @fields) do
      [] ->
        {rows, extra} = matches |> Enum.slice(offset, 26) |> Enum.split(25)
        %{results: Enum.map(rows, & &1.session), offset: offset, limit: 25, hasMore: extra != []}

      sorts ->
        matches
        |> Enum.to_list()
        |> sort(sorts)
        |> Tables.page(offset, %{}, & &1.session)
    end
  end

  defp sort(rows, sorts), do: Tables.sort(rows, sorts, & &1.values, & &1.session.key)

  defp project(session, context) do
    app = session.app_session
    paths = String.split(session.checkout || "", ", ", trim: true)
    checkouts = Enum.flat_map(paths, &List.wrap(context.paths[&1]))

    checkouts =
      if checkouts == [] && app, do: List.wrap(context.ids[app.checkout_id]), else: checkouts

    own =
      (app && context.tickets[app.session_id]) ||
        (session.conversation && session.conversation.ticket)

    own = own && (context.identifiers[String.downcase(own.identifier)] || own)

    tickets =
      if own,
        do: [own],
        else: checkouts |> Enum.map(&List.first(&1.tickets)) |> Enum.reject(&is_nil/1)

    prs = checkouts |> Enum.filter(& &1.url) |> Enum.uniq_by(& &1.url)

    branches =
      checkouts |> Enum.map(& &1.dir.branch) |> Enum.reject(&(&1 in [nil, ""])) |> Enum.join(", ")

    terminal =
      app &&
        (app.name || context.names[app.session_id] ||
           (session.conversation && session.conversation[:terminal_name]))

    %{
      session: session,
      harness: harness(app, session.conversation),
      checkout_names: paths ++ Enum.map(checkouts, & &1.dir.title),
      tickets: tickets,
      prs: prs,
      values: %{
        user: session.user,
        checkout: empty(session.checkout),
        ticket: CheckoutTable.ticket_key(List.first(tickets)),
        pullRequest: first_pr_number(prs),
        branch: empty(branches),
        terminal: empty(terminal),
        session: session.name,
        socket: session.socket,
        status: session.status,
        command: empty(session.command),
        lastUsed: timestamp(session.last_activity_at),
        checkoutLastUsed:
          checkouts
          |> Enum.map(&timestamp(&1.dir.last_terminal_used_at))
          |> Enum.reject(&is_nil/1)
          |> Enum.max(fn -> nil end)
      }
    }
  end

  # A session minions didn't start has neither a harness nor "shell".
  defp harness(%{kind: "shell"}, _conversation), do: "shell"
  defp harness(%{agent: agent}, _conversation) when is_binary(agent), do: agent
  defp harness(_app, %{agent: agent}), do: agent
  defp harness(_app, _conversation), do: nil

  defp empty(""), do: nil
  defp empty(value), do: value
  defp first_pr_number([row | _]), do: row.values.number
  defp first_pr_number([]), do: nil

  defp timestamp(%DateTime{} = at), do: DateTime.to_unix(at, :microsecond)

  defp timestamp(value) when is_binary(value) do
    case DateTime.from_iso8601(value) do
      {:ok, at, _} -> timestamp(at)
      _ -> nil
    end
  end

  defp timestamp(_), do: nil

  defp filters(params) do
    %{
      mine: params["scope"] == "mine",
      name: Tables.text(params["name"]),
      checkout: Tables.text(params["checkout"]),
      ticket: Tables.text(params["ticket"]),
      text: Tables.text(params["ticket_text"]),
      number: Tables.text(params["number"]),
      status: params["status"],
      harnesses: harnesses(params["harness"])
    }
  end

  # Comma-separated harness keys or "shell"; none shows every session.
  defp harnesses(keys) when is_binary(keys), do: String.split(keys, ",", trim: true)
  defp harnesses(_), do: []

  defp matches?(row, filters) do
    (not filters.mine or row.session.mine) and
      (filters.status in [nil, ""] or row.session.status == filters.status) and
      (filters.harnesses == [] or row.harness in filters.harnesses) and
      any_text?(row.checkout_names, filters.checkout) and
      any_text?([row.values.terminal, row.session.name], filters.name) and
      any_text?(Enum.map(row.tickets, & &1.identifier), filters.ticket) and
      any_text?(Enum.flat_map(row.tickets, &[&1.title, Map.get(&1, :description)]), filters.text) and
      any_text?(Enum.map(row.prs, &to_string(&1.values.number)), filters.number)
  end

  defp any_text?(_values, nil), do: true
  defp any_text?(values, needle), do: Enum.any?(values, &Tables.contains?(&1, needle))
end
