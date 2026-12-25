defmodule MinionsWeb.AgentPlanControllerTest do
  use MinionsWeb.ConnCase, async: false

  alias Minions.Workflow
  alias Minions.Workflow.{Actions, PullRequest, Repository, Ticket, WorkItem}

  setup do
    pid = Ecto.Adapters.SQL.Sandbox.start_owner!(Minions.Repo, shared: true)
    on_exit(fn -> Ecto.Adapters.SQL.Sandbox.stop_owner(pid) end)

    user = Ash.Seed.seed!(Minions.Accounts.User, %{username: "planner"})
    ticket = Ash.create!(Ticket, %{linear_id: "a", identifier: "CORE-1", title: "First"})
    repo = Ash.create!(Repository, %{name: "api", remote: "https://example.test/api"})
    item = %{id: Ecto.UUID.generate(), ticket_id: ticket.id, repository_id: repo.id}
    plan = Workflow.create_plan!("Week 1", actor: user)
    Workflow.configure_plan!(plan, [item], 1, actor: user)

    %{
      user: user,
      ticket: ticket,
      repo: repo,
      token: token(user, "laptop"),
      plan: "/api/plans/#{plan.id}",
      item: "/api/plans/#{plan.id}/items/#{item.id}"
    }
  end

  defp token(user, name) do
    {:ok, created} = Actions.run(:create_agent_token, %{name: name}, user)
    created
  end

  defp call(token, method, path, params \\ %{}) do
    conn =
      build_conn()
      |> put_req_header("authorization", "Bearer #{token.token}")
      |> put_req_header("content-type", "application/json")
      |> dispatch(
        @endpoint,
        method,
        path,
        if(method == :get, do: nil, else: Jason.encode!(params))
      )

    {conn.status, Jason.decode!(conn.resp_body)}
  end

  test "needs a live token of its own, from this machine", ctx do
    assert %{status: 401} = get(build_conn(), ctx.plan)
    assert {401, _} = call(%{token: "minions_wrong"}, :get, ctx.plan)
    assert {200, %{"plans" => [%{"name" => "Week 1"}]}} = call(ctx.token, :get, "/api/plans")

    # A signed-in browser session isn't a token.
    {:ok, jwt, _} = AshAuthentication.Jwt.token_for_user(ctx.user)

    signed_in =
      build_conn()
      |> init_test_session(%{})
      |> AshAuthentication.Plug.Helpers.store_in_session(
        Ash.Resource.put_metadata(ctx.user, :token, jwt)
      )

    assert %{status: 401} = get(signed_in, ctx.plan)

    remote =
      build_conn()
      |> Map.put(:remote_ip, {10, 0, 0, 2})
      |> put_req_header("authorization", "Bearer #{ctx.token.token}")

    assert %{status: 403} = get(remote, ctx.plan)

    Minions.Repo.query!("UPDATE agent_tokens SET expires_at = now() - interval '1 minute'")
    assert {401, _} = call(ctx.token, :get, ctx.plan)
  end

  test "tokens are listed without their value and only their owner revokes them", ctx do
    assert {:ok, %{tokens: [listed]}} = Actions.run(:agent_tokens, %{}, ctx.user)
    assert listed.name == "laptop"
    refute Map.has_key?(listed, :token) or Map.has_key?(listed, :hash)

    other = Ash.Seed.seed!(Minions.Accounts.User, %{username: "other"})
    assert {:ok, %{tokens: []}} = Actions.run(:agent_tokens, %{}, other)
    assert {:error, _} = Actions.run(:revoke_agent_token, %{id: listed.id}, other)
    assert {200, _} = call(ctx.token, :get, ctx.plan)

    assert {200, _} = call(ctx.token, :post, ctx.item <> "/claim", %{holder: "Otter"})
    assert {:ok, _} = Actions.run(:revoke_agent_token, %{id: listed.id}, ctx.user)
    assert {401, _} = call(ctx.token, :get, ctx.plan)
    assert Ash.read!(Workflow.Claim) == []
  end

  test "one holder claims an item until it's released or expires", ctx do
    path = ctx.item <> "/claim"
    claim = fn token, holder -> call(token, :post, path, %{holder: holder, minutes: 5}) end
    second = token(ctx.user, "desktop")

    assert {200, %{"holder" => "Otter"}} = claim.(ctx.token, "Otter")
    assert {200, _} = claim.(ctx.token, "Otter")

    assert {409, %{"error" => %{"code" => "claimed", "message" => held}}} =
             claim.(ctx.token, "Owl")

    assert held =~ "Otter"
    assert {409, _} = claim.(second, "Otter")
    assert {409, _} = call(second, :delete, path, %{holder: "Otter"})

    assert {200, %{"items" => [%{"claim" => %{"holder" => "Otter"}}]}} =
             call(second, :get, ctx.plan)

    assert {200, _} = call(ctx.token, :delete, path, %{holder: "Otter"})
    assert {200, _} = claim.(second, "Owl")

    # A person can take it away.
    args = %{ticket_id: ctx.ticket.id, repository_id: ctx.repo.id}
    assert {:ok, _} = Actions.run(:release_claim, args, ctx.user)
    assert {200, _} = claim.(ctx.token, "Otter")

    Minions.Repo.query!("UPDATE workflow_claims SET expires_at = now() - interval '1 second'")
    assert {200, %{"items" => [%{"claim" => nil}]}} = call(second, :get, ctx.plan)
    assert {200, _} = claim.(second, "Owl")
  end

  test "refuses a bad claim", ctx do
    path = ctx.item <> "/claim"

    for params <- [
          %{},
          %{holder: " "},
          %{holder: "Otter", minutes: 0},
          %{holder: "Otter", minutes: "5"},
          %{holder: String.duplicate("x", 101)}
        ] do
      assert {422, _} = call(ctx.token, :post, path, params)
    end

    missing = ctx.plan <> "/items/#{Ecto.UUID.generate()}/claim"
    assert {404, _} = call(ctx.token, :post, missing, %{holder: "Otter"})
    assert {404, _} = call(ctx.token, :get, "/api/plans/nope")
    assert {404, _} = call(ctx.token, :get, "/api/plans/#{Ecto.UUID.generate()}")
  end

  test "evidence shows the latest per environment and goes out of date with the branch", ctx do
    path = ctx.item <> "/evidence"
    [old, new] = [String.duplicate("a", 40), String.duplicate("b", 40)]
    evidence = %{commit: old, environment: "beta", result: "failed", links: ["https://x.test/1"]}

    assert {422, %{"error" => %{"code" => "no_work_item"}}} =
             call(ctx.token, :post, path, evidence)

    item = Ash.create!(WorkItem, %{ticket_id: ctx.ticket.id, repository_id: ctx.repo.id})
    assert {200, _} = call(ctx.token, :post, path, evidence)

    shown = fn ->
      {200, %{"items" => [%{"evidence" => evidence}]}} = call(ctx.token, :get, ctx.plan)
      Enum.map(evidence, &{&1["environment"], &1["result"], &1["current"]})
    end

    assert shown.() == [{"beta", "failed", nil}]
    passed = %{evidence | result: "passed", commit: "AAAAAAAA"}
    assert {200, %{"recorded_by" => "planner (laptop)"}} = call(ctx.token, :post, path, passed)
    assert {200, _} = call(ctx.token, :post, path, %{passed | environment: "local"})

    pr =
      Ash.create!(PullRequest, %{
        work_item_id: item.id,
        number: 1,
        url: "https://example.test/1",
        state: "OPEN",
        head: "core-1",
        head_sha: old
      })

    assert shown.() == [{"local", "passed", true}, {"beta", "passed", true}]
    Ash.update!(pr, %{head_sha: new})
    assert shown.() == [{"local", "passed", false}, {"beta", "passed", false}]

    for bad <- [
          %{commit: "main"},
          %{commit: nil},
          %{result: "maybe"},
          %{environment: ""},
          %{links: ["javascript:alert(1)"]}
        ] do
      assert {422, _} = call(ctx.token, :post, path, Map.merge(evidence, bad))
    end
  end

  test "approvals are a person's to give; the API only reads them", ctx do
    set = fn step, granted ->
      args = %{ticket_id: ctx.ticket.id, step: step, granted: granted}
      assert {:ok, _} = Actions.run(:set_ticket_approval, args, ctx.user)
    end

    steps = fn ->
      {200, %{"items" => [%{"approvals" => approvals}]}} = call(ctx.token, :get, ctx.plan)
      Enum.map(approvals, &{&1["step"], &1["granted_by"]})
    end

    assert steps.() == []
    set.(:implement, true)
    set.(:implement, true)
    set.(:push, true)
    assert steps.() == [{"implement", "planner"}, {"push", "planner"}]
    set.(:push, false)
    assert steps.() == [{"implement", "planner"}]

    api =
      for %{path: "/api/" <> _ = path, verb: verb} <- MinionsWeb.Router.__routes__(),
          verb != :get,
          do: {verb, path |> String.split("/") |> List.last()}

    assert Enum.sort(api) == [delete: "claim", post: "claim", post: "evidence"]
  end
end
