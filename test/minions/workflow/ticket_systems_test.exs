defmodule Minions.Workflow.TicketSystemsTest do
  use Minions.DataCase, async: false

  alias Minions.Integrations.{Jira, TicketRefresh}
  alias Minions.Workflow.{Actions, Ticket, TicketSystem}

  setup do
    Application.put_env(:minions, :jira_req_options, plug: {Req.Test, __MODULE__})
    Application.put_env(:minions, :github_issues_command, &github/3)

    on_exit(fn ->
      Application.delete_env(:minions, :jira_req_options)
      Application.delete_env(:minions, :github_issues_command)
    end)

    Req.Test.stub(__MODULE__, fn conn ->
      assert conn.host in ["acme.atlassian.net", "second.atlassian.net"]

      assert Plug.Conn.get_req_header(conn, "authorization") == [
               "Basic " <> Base.encode64("a@example.test:secret")
             ]

      issue = %{
        id: "101",
        key: "DEV-7",
        fields: %{
          summary: "Login",
          status: %{name: "Open"},
          created: "2026-01-01T01:02:03.000+0000",
          customfield_10020: [
            %{id: 9, name: "Sprint 9", state: "closed"},
            %{id: 4, name: "Sprint 4", state: "active"},
            %{id: 5, name: "Sprint 5", state: "future"}
          ],
          description: %{
            type: "doc",
            content: [%{type: "paragraph", content: [%{text: "Steps"}]}]
          }
        }
      }

      case conn.request_path do
        "/rest/api/3/myself" ->
          Req.Test.json(conn, %{accountId: "account"})

        "/rest/api/3/search/jql" ->
          assert Plug.Conn.fetch_query_params(conn).query_params["jql"] ==
                   ~s(text ~ "login" ORDER BY updated DESC)

          Req.Test.json(conn, %{issues: [issue], nextPageToken: "next"})

        "/rest/api/3/issue/" <> id when id in ["DEV-7", "101"] ->
          schema = %{customfield_10020: %{custom: "com.pyxis.greenhopper.jira:gh-sprint"}}
          expanded = Plug.Conn.fetch_query_params(conn).query_params["expand"] == "schema"
          Req.Test.json(conn, if(expanded, do: Map.put(issue, :schema, schema), else: issue))
      end
    end)

    %{
      user: Ash.Seed.seed!(Minions.Accounts.User, %{email: "a@example.test", admin: true}),
      other: Ash.Seed.seed!(Minions.Accounts.User, %{email: "b@example.test"})
    }
  end

  defp github("gh", ["api", "--hostname", "github.com", "--method", "GET", path | args], opts) do
    assert opts[:env] == []

    issue = %{
      id: 101,
      number: 7,
      title: "Login",
      state: "open",
      html_url: "https://github.com/Org/App/issues/7"
    }

    response =
      case path do
        "repos/org/app" ->
          %{full_name: "Org/App", has_issues: true}

        "repos/org/app/issues/7" ->
          issue

        "repos/org/app/issues/8" ->
          %{pull_request: %{}}

        "search/issues" ->
          assert ~s(q=repo:org/app is:issue in:title,body "login") in args
          %{items: [issue, %{pull_request: %{}}], total_count: 26}
      end

    {Jason.encode!(response), 0}
  end

  defp jira(user, site) do
    assert {:ok, %{id: id}} =
             Actions.run(
               :configure_jira,
               %{site: site, email: "a@example.test", api_key: "secret"},
               user
             )

    id
  end

  defp rpc(user, action, params) do
    conn = Phoenix.ConnTest.build_conn() |> Ash.PlugHelpers.set_actor(user)

    AshRpc.run_action(AshTypescript.RpcProfile, conn, Map.put(params, "action", action))
    |> Jason.encode!()
    |> Jason.decode!()
  end

  test "a Jira connection belongs to one user and one validated site", %{user: user, other: other} do
    assert {:error, %{code: "jira_site"}} =
             Actions.run(:configure_jira, %{site: "example.net", email: "a", api_key: "x"}, user)

    id = jira(user, "https://acme.atlassian.net/")
    assert ^id = jira(user, "acme.atlassian.net")
    assert Jira.accounts(user) == %{id => "a@example.test"}

    assert %{"data" => %{"jira_accounts" => %{^id => "a@example.test"}}} =
             rpc(user, "user_session", %{})

    assert %{rows: [[encrypted]]} =
             Minions.Repo.query!("SELECT encrypted_api_token FROM jira_connections")

    refute encrypted =~ "secret"
    assert Jira.accounts(other) == %{}

    assert {:error, %{code: "jira_missing"}} =
             Actions.run(:search_provider_tickets, %{ticket_system_id: id, term: "DEV-7"}, other)

    assert {:ok, _} = Actions.run(:disconnect_jira, %{ticket_system_id: id}, other)

    assert {:ok, %{nodes: [%{id: "101"}]}} =
             Actions.run(:search_provider_tickets, %{ticket_system_id: id, term: "dev-7"}, user)

    assert {:ok, _} = Actions.run(:disconnect_jira, %{ticket_system_id: id}, user)
    assert Jira.accounts(user) == %{}
  end

  test "same external IDs stay separate across providers and Jira sites through tracking and refresh",
       %{user: user} do
    first = jira(user, "acme.atlassian.net")
    second = jira(user, "second.atlassian.net")

    assert {:ok, %{id: github}} =
             Actions.run(:configure_github_issues, %{repository: "org/app"}, user)

    assert %{"success" => true, "data" => systems} =
             rpc(user, "list_ticket_systems", %{
               "fields" => ["id", "scope", "provider", "enabled"]
             })

    assert Enum.count(systems) == 4

    for {id, ref, label, url, cursor} <- [
          {first, "101", "acme/DEV-7", "https://acme.atlassian.net/browse/DEV-7", "next"},
          {second, "101", "second/DEV-7", "https://second.atlassian.net/browse/DEV-7", "next"},
          {github, "7", "org/app#7", "https://github.com/org/app/issues/7", "2"}
        ] do
      input = %{"ticketSystemId" => id, "term" => "login"}

      assert %{
               "success" => true,
               "data" => %{
                 "nodes" => [%{"identifier" => ^label, "url" => ^url, "id" => ^ref}],
                 "pageInfo" => %{"endCursor" => ^cursor}
               }
             } =
               rpc(user, "search_provider_tickets", %{"input" => input})

      args = %{ticket_system_id: id, reference: ref}
      assert {:ok, %{id: saved}} = Actions.run(:track_provider_ticket, args, user)
      assert {:ok, %{id: ^saved}} = Actions.run(:track_provider_ticket, args, user)

      assert {:ok, %{nodes: [%{trackedTicketId: ^saved, identifier: ^label}]}} =
               Actions.run(
                 :search_provider_tickets,
                 %{ticket_system_id: id, term: "login", tracked: true},
                 user
               )

      assert {:ok, %{id: ^saved}} = Actions.run(:refresh_ticket, %{ticket_id: saved}, user)
      ticket = Ash.get!(Ticket, saved)
      assert ticket.ticket_system_id == id
      assert ticket.url == url

      if id == github do
        assert {ticket.cycle, ticket.cycle_url} == {nil, nil}
      else
        assert ticket.description == "Steps"
        assert ticket.cycle == "Sprint 4"

        assert %{host: host, path: "/issues/", query: query} = URI.parse(ticket.cycle_url)
        assert host == URI.parse(url).host
        assert URI.decode_query(query) == %{"jql" => "sprint = 4"}
      end
    end

    assert {:ok, %{"nodes" => []}} =
             Actions.run(
               :search_provider_tickets,
               %{ticket_system_id: TicketSystem.linear_id(), term: "login", tracked: true},
               user
             )

    assert {:ok, _} = TicketRefresh.sync(DateTime.add(DateTime.utc_now(), 86400))
    assert length(Ash.read!(Ticket)) == 3

    assert %{"success" => true, "data" => rows} =
             rpc(user, "get_tickets", %{
               "fields" => [
                 "id",
                 "identifier",
                 "linearId",
                 %{"ticketSystem" => ["id", "provider", "scope"]}
               ]
             })

    assert Enum.any?(
             rows,
             &match?(
               %{
                 "identifier" => "org/app#7",
                 "linearId" => nil,
                 "ticketSystem" => %{
                   "id" => ^github,
                   "provider" => "github",
                   "scope" => "org/app"
                 }
               },
               &1
             )
           )
  end

  test "the common search endpoint routes Linear by system and preserves its team filter", %{
    user: user
  } do
    Application.put_env(:minions, :linear_req_options, plug: {Req.Test, __MODULE__})
    on_exit(fn -> Application.delete_env(:minions, :linear_req_options) end)
    Minions.Integrations.Linear.save_tokens(user, %{"access_token" => "linear-token"})

    Req.Test.expect(__MODULE__, fn conn ->
      assert conn.host == "api.linear.app"
      {:ok, body, conn} = Plug.Conn.read_body(conn)

      assert %{"term" => "login", "filter" => %{"team" => %{"key" => %{"in" => ["DEV"]}}}} =
               Jason.decode!(body)["variables"]

      Req.Test.json(conn, %{data: %{searchIssues: %{nodes: [], pageInfo: %{hasNextPage: false}}}})
    end)

    input = %{
      "ticketSystemId" => TicketSystem.linear_id(),
      "term" => "login",
      "teamPrefixes" => ["DEV"]
    }

    assert %{"success" => true, "data" => %{"nodes" => []}} =
             rpc(user, "search_provider_tickets", %{"input" => input})

    Req.Test.verify!(__MODULE__)
  end

  test "GitHub excludes PRs and disabled systems retain their saved links", %{
    user: user,
    other: other
  } do
    assert {:ok, %{id: id}} =
             Actions.run(:configure_github_issues, %{repository: "org/app"}, user)

    assert {:ok, %{nodes: []}} =
             Actions.run(:search_provider_tickets, %{ticket_system_id: id, term: "#8"}, user)

    assert {:error, %{code: "not_issue"}} =
             Actions.run(:track_provider_ticket, %{ticket_system_id: id, reference: "8"}, user)

    assert {:ok, %{id: saved}} =
             Actions.run(:track_provider_ticket, %{ticket_system_id: id, reference: "7"}, user)

    assert {:error, %{code: "forbidden"}} =
             Actions.run(:configure_github_issues, %{repository: "org/app"}, other)

    args = %{ticket_system_id: id, enabled: false}
    assert {:error, %{code: "forbidden"}} = Actions.run(:set_ticket_system_enabled, args, other)
    assert {:ok, _} = Actions.run(:set_ticket_system_enabled, args, user)

    assert {:error, %{code: "disabled_system"}} =
             Actions.run(:search_provider_tickets, %{ticket_system_id: id, term: "#7"}, user)

    assert {:ok, _} = TicketRefresh.sync(DateTime.add(DateTime.utc_now(), 86400))
    assert Ash.get!(Ticket, saved).url == "https://github.com/org/app/issues/7"
  end
end
