defmodule Minions.Integrations.Jira do
  @moduledoc "Read-only Jira Cloud client. Each credential is bound to a verified site and user."
  import Minions.Workflow.Store
  require Ash.Query
  alias Minions.Workflow.{JiraConnection, TicketSystem}

  @site ~r/\A[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.atlassian\.net\z/
  @key ~r/\A[A-Z][A-Z0-9_]*-[1-9]\d*\z/
  @fields "summary,status,assignee,description,created"
  # The sprint is a custom field whose ID differs by site, so a fetched issue
  # brings every field with a schema that tells which one it is.
  @all_fields "*all,-comment,-worklog,-attachment"
  @sprint_field "com.pyxis.greenhopper.jira:gh-sprint"

  def configure(user, args) do
    site =
      args.site
      |> String.trim()
      |> String.downcase()
      |> String.replace_prefix("https://", "")
      |> String.trim_trailing("/")

    unless Regex.match?(@site, site),
      do: fail("jira_site", "Enter a Jira Cloud site such as acme.atlassian.net.")

    credentials = %{email: String.trim(args.email), api_token: String.trim(args.api_key)}

    case request(site, credentials, "myself") do
      %{"accountId" => id} when is_binary(id) -> :ok
      _ -> fail("jira_account", "Jira could not verify this account.")
    end

    {:ok, system} =
      transaction(fn ->
        system = TicketSystem.register("jira", site)

        case connection(user, system) do
          nil ->
            Ash.create!(
              JiraConnection,
              Map.merge(credentials, %{user_id: user.id, ticket_system_id: system.id}),
              authorize?: false
            )

          existing ->
            Ash.update!(existing, credentials, authorize?: false)
        end

        system
      end)

    %{id: system.id}
  end

  def accounts(user) do
    JiraConnection |> Ash.read!(actor: user) |> Map.new(&{&1.ticket_system_id, &1.email})
  end

  def disconnect(user, system) do
    if saved = connection(user, system), do: Ash.destroy!(saved, actor: user)
    %{}
  end

  defp connection(user, system) do
    JiraConnection
    |> Ash.Query.filter(ticket_system_id == ^system.id)
    |> Ash.read_one!(actor: user)
  end

  defp credentials(user, system) do
    case connection(user, system) do
      nil ->
        fail("jira_missing", "Connect your account for #{system.scope} in Settings → Tickets.")

      saved ->
        Ash.load!(saved, :api_token, actor: user)
    end
  end

  def search(user, system, term, cursor) do
    auth = credentials(user, system)
    key = String.upcase(term)

    if Regex.match?(@key, key) do
      case issue(system, auth, key) do
        nil -> {[], nil}
        result -> {[result], nil}
      end
    else
      # Quote the user's search as a JQL string, never as a JQL expression.
      params = [
        jql: "text ~ " <> Jason.encode!(term) <> " ORDER BY updated DESC",
        fields: @fields,
        maxResults: 25
      ]

      params = if cursor, do: Keyword.put(params, :nextPageToken, cursor), else: params

      case request(system.scope, auth, "search/jql", params) do
        %{"issues" => issues} = page when is_list(issues) ->
          {Enum.map(issues, &normalize(system, &1)), page["nextPageToken"]}

        _ ->
          unavailable()
      end
    end
  end

  def fetch(user, system, id) do
    unless Regex.match?(~r/\A[1-9]\d*\z/, id),
      do: fail("invalid_issue", "Choose a Jira issue from search results.")

    params = [fields: @all_fields, expand: "schema"]
    issue(system, credentials(user, system), id, params) || unavailable()
  end

  defp issue(system, auth, id, params \\ [fields: @fields]) do
    case request(system.scope, auth, "issue/" <> id, params) do
      nil -> nil
      response -> normalize(system, response)
    end
  end

  defp request(site, account, path, params \\ []) do
    unless Regex.match?(@site, site), do: unavailable()

    options = [
      auth: {:basic, account.email <> ":" <> account.api_token},
      params: params,
      redirect: false,
      retry: false,
      receive_timeout: 15_000
    ]

    case Req.get(
           "https://#{site}/rest/api/3/#{path}",
           Keyword.merge(options, Application.get_env(:minions, :jira_req_options, []))
         ) do
      {:ok, %{status: 200, body: body}} when is_map(body) ->
        body

      {:ok, %{status: 404}} ->
        nil

      {:ok, %{status: status}} when status in [401, 403] ->
        fail("jira_access", "Check the Jira email, API token and permissions for this site.")

      _ ->
        unavailable()
    end
  end

  defp unavailable,
    do: fail("jira_failed", "Could not read Jira Cloud. Check your connection and issue access.")

  defp normalize(
         system,
         %{"id" => id, "key" => key, "fields" => %{"summary" => title} = fields} = issue
       )
       when is_binary(id) and is_binary(key) and is_binary(title) do
    unless Regex.match?(@key, key) and Regex.match?(~r/\A[1-9]\d*\z/, id), do: unavailable()

    sprint = sprint(issue)

    %{
      external_id: id,
      identifier: TicketSystem.identifier(system, key),
      url: TicketSystem.url(system, key),
      title: title,
      description: description(fields["description"]),
      assignee: get_in(fields, ["assignee", "displayName"]),
      linear_created_at: fields["created"],
      cycle: sprint && sprint["name"],
      cycle_url: sprint && sprint_url(system, sprint),
      linear_status: get_in(fields, ["status", "name"]),
      linear_state_type:
        if(get_in(fields, ["status", "statusCategory", "key"]) == "done",
          do: "completed",
          else: "active"
        )
    }
  end

  defp normalize(_, _), do: unavailable()

  # An issue keeps the closed sprints it was in: its open sprint wins, else the
  # latest one.
  defp sprint(%{"schema" => %{} = schema, "fields" => fields}) do
    with {field, _} <- Enum.find(schema, &match?({_, %{"custom" => @sprint_field}}, &1)),
         sprints when is_list(sprints) <- fields[field] do
      sprints
      |> Enum.filter(
        &match?(%{"id" => id, "name" => name} when is_integer(id) and is_binary(name), &1)
      )
      |> Enum.max_by(&{sprint_rank(&1["state"]), &1["id"]}, fn -> nil end)
    else
      _ -> nil
    end
  end

  defp sprint(_issue), do: nil

  defp sprint_rank("active"), do: 2
  defp sprint_rank("future"), do: 1
  defp sprint_rank(_state), do: 0

  # The sprint's issues. Its board's address depends on the kind of project.
  defp sprint_url(system, sprint),
    do: "https://#{system.scope}/issues/?" <> URI.encode_query(jql: "sprint = #{sprint["id"]}")

  # Jira v3 descriptions use Atlassian Document Format.
  defp description(nil), do: nil
  defp description(value) when is_binary(value), do: value
  defp description(%{"text" => text}) when is_binary(text), do: text
  defp description(%{"type" => "hardBreak"}), do: "\n"

  defp description(%{"content" => children} = node) when is_list(children) do
    separator = if node["type"] == "paragraph", do: "", else: "\n"
    Enum.map_join(children, separator, &description/1)
  end

  defp description(_), do: ""
end
