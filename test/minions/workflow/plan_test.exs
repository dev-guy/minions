defmodule Minions.Workflow.PlanTest do
  use Minions.DataCase, async: true

  alias Minions.Workflow

  alias Minions.Workflow.{
    Repository,
    Reservation,
    Ticket,
    Checkout,
    WorkItem,
    WorkItemTicket
  }

  setup do
    %{actor: Ash.Seed.seed!(Minions.Accounts.User, %{username: "planner"})}
  end

  defp ticket(identifier, title, archived \\ false, cycle \\ nil) do
    Ash.create!(Ticket, %{
      linear_id: identifier,
      identifier: identifier,
      title: title,
      archived: archived,
      cycle: cycle
    })
  end

  defp repo(name),
    do: Ash.create!(Repository, %{name: name, remote: "https://example.test/#{name}"})

  defp work_item(ticket, %Repository{} = repo, status),
    do: Ash.create!(WorkItem, %{ticket_id: ticket.id, repository_id: repo.id, status: status})

  defp work_item(ticket, repo_name, status), do: work_item(ticket, repo(repo_name), status)

  # A plan item: the ticket's change in one repository.
  defp entry(ticket, repo, depends_on \\ []),
    do: %{
      id: Ecto.UUID.generate(),
      ticket_id: ticket.id,
      repository_id: repo.id,
      depends_on: Enum.map(depends_on, & &1.id)
    }

  # The same item with a checkout planned for it.
  defp in_checkout(entry, checkout), do: Map.put(entry, :checkout_id, checkout.id)

  defp checkout(name, repo, attrs \\ %{}) do
    Ash.Seed.seed!(
      Checkout,
      Map.merge(
        %{
          path: "/tmp/plan-#{name}",
          kind: if(repo, do: "clone", else: "directory"),
          repository_id: repo && repo.id
        },
        attrs
      )
    )
  end

  defp queue(plan, actor) do
    Workflow.get_plan!(plan.id, load: [:queue], actor: actor).queue
  end

  defp message(error), do: Exception.message(error)

  test "plans need a signed-in user", %{actor: actor} do
    assert {:error, %Ash.Error.Forbidden{}} = Workflow.create_plan("Week 1")
    assert {:ok, plan} = Workflow.create_plan("  Week 1 ", actor: actor)
    assert plan.name == "Week 1"
    assert Workflow.list_plans!() == []
    assert [%{id: id}] = Workflow.list_plans!(actor: actor)
    assert id == plan.id
  end

  test "a plan starts active and can be marked inactive without changing its version",
       %{actor: actor} do
    plan = Workflow.create_plan!("Week 1", actor: actor)
    assert plan.active

    assert {:error, %Ash.Error.Forbidden{}} = Workflow.set_plan_active(plan, false)
    plan = Workflow.set_plan_active!(plan, false, actor: actor)
    refute plan.active
    assert plan.version == 1
    assert Workflow.set_plan_active!(plan, true, actor: actor).active
  end

  test "a plan names Linear cycles that can change without refusing an open edit",
       %{actor: actor} do
    first = ticket("CORE-1", "First")

    plan =
      Workflow.create_plan!("Week 1", %{cycles: ["CORE · Cycle 42", "GROW · Cycle 7"]},
        actor: actor
      )

    assert plan.cycles == ["CORE · Cycle 42", "GROW · Cycle 7"]

    plan =
      Workflow.set_plan_cycles!(plan, [" CORE · Cycle 43 ", "CORE · Cycle 43", "GROW · Cycle 8"],
        actor: actor
      )

    assert {plan.cycles, plan.version} == {["CORE · Cycle 43", "GROW · Cycle 8"], 1}

    assert Workflow.configure_plan!(plan, [entry(first, repo("api"))], 1, actor: actor).version ==
             2

    assert Workflow.set_plan_cycles!(plan, [], actor: actor).cycles == []
  end

  test "unplanned lists unarchived tickets in the plan's cycles that it leaves out",
       %{actor: actor} do
    planned = ticket("CORE-1", "Planned", false, "Cycle 42")
    ticket("CORE-2", "Left out", false, "Cycle 42")
    ticket("CORE-3", "Archived", true, "Cycle 42")
    ticket("CORE-4", "Another cycle", false, "Cycle 43")
    ticket("GROW-1", "Other team's cycle", false, "Cycle 7")
    ticket("GROW-2", "Same number, other team", false, "Cycle 42")

    plan =
      Workflow.create_plan!("Week 1", %{cycles: ["CORE · Cycle 42", "GROW · Cycle 7"]},
        actor: actor
      )

    plan = Workflow.configure_plan!(plan, [entry(planned, repo("api"))], 1, actor: actor)

    unplanned = fn plan ->
      Workflow.get_plan!(plan.id, load: [:unplanned], actor: actor).unplanned
    end

    assert Enum.map(unplanned.(plan), & &1.identifier) == ["CORE-2", "GROW-1"]

    # A cycle without a team, as older plans have, matches every team.
    any_team = Workflow.create_plan!("Any team", %{cycles: ["Cycle 42"]}, actor: actor)
    assert Enum.map(unplanned.(any_team), & &1.identifier) == ["CORE-1", "CORE-2", "GROW-2"]

    assert unplanned.(Workflow.create_plan!("Anything", actor: actor)) == []
  end

  test "plans list active ones first, by name and status, a page at a time", %{actor: actor} do
    [alpha, _beta, gamma] =
      for name <- ["Alpha 1", "Beta 2", "Gamma 1"], do: Workflow.create_plan!(name, actor: actor)

    Workflow.set_plan_active!(gamma, false, actor: actor)

    list = fn args ->
      page = Workflow.list_plans!(args, actor: actor, page: [limit: 2, count: true])
      {Enum.map(page.results, & &1.name), page.count, page.more?}
    end

    assert list.(%{}) == {["Beta 2", "Alpha 1"], 3, true}
    assert list.(%{name: "A 1"}) == {["Alpha 1", "Gamma 1"], 2, false}
    assert list.(%{active: false}) == {["Gamma 1"], 1, false}
    assert list.(%{name: "a 1", active: true}) == {[alpha.name], 1, false}
    assert list.(%{name: "%"}) == {[], 0, false}
  end

  test "plans sort by several columns, with the default order breaking ties", %{actor: actor} do
    [old_a, new_a, b, _c] =
      for name <- ["A", "A", "B", "C"], do: Workflow.create_plan!(name, actor: actor)

    for plan <- [old_a, b], do: Workflow.set_plan_active!(plan, false, actor: actor)

    list = fn sort ->
      for plan <- Workflow.list_plans!(%{sort: sort}, actor: actor), do: {plan.name, plan.active}
    end

    assert list.([]) == [{"C", true}, {"A", true}, {"B", false}, {"A", false}]
    assert list.(["inserted_at"]) == [{"A", false}, {"A", true}, {"B", false}, {"C", true}]
    assert list.(["-inserted_at"]) == [{"C", true}, {"B", false}, {"A", true}, {"A", false}]
    assert list.(["status", "name"]) == [{"A", true}, {"C", true}, {"A", false}, {"B", false}]
    assert list.(["-status", "-name"]) == [{"B", false}, {"A", false}, {"C", true}, {"A", true}]

    by_name = Workflow.list_plans!(%{sort: ["name", "inserted_at"]}, actor: actor)
    assert [old_a.id, new_a.id] == by_name |> Enum.take(2) |> Enum.map(& &1.id)

    assert {:error, %Ash.Error.Invalid{}} =
             Workflow.list_plans(%{sort: ["version"]}, actor: actor)
  end

  test "tickets lists each plan's tickets once, in the plan's order", %{actor: actor} do
    [api, web] = [repo("tickets-api"), repo("tickets-web")]
    [first, second] = [ticket("T-1", "First"), ticket("T-2", "Second")]

    planned = Workflow.create_plan!("Planned", actor: actor)

    Workflow.configure_plan!(
      planned,
      [entry(second, api), entry(first, api), entry(second, web)],
      planned.version,
      actor: actor
    )

    empty = Workflow.create_plan!("Empty", actor: actor)

    tickets =
      [actor: actor, load: [:tickets]]
      |> Workflow.list_plans!()
      |> Map.new(&{&1.id, Enum.map(&1.tickets, fn ticket -> ticket.identifier end)})

    assert tickets == %{planned.id => ["T-2", "T-1"], empty.id => []}
  end

  test "a ticket changing several repositories has one item, and one status, per repository",
       %{actor: actor} do
    ticket = ticket("CORE-10", "Two repositories")
    api = repo("api")
    web = repo("web")
    worker = repo("worker")
    api_item = work_item(ticket, api, "approved")
    Ash.update!(api_item, %{testing: "passed"})
    web_item = work_item(ticket, web, "awaiting_testing")

    plan = Workflow.create_plan!("Week 1", actor: actor)

    plan =
      Workflow.configure_plan!(
        plan,
        [entry(ticket, web), entry(ticket, api), entry(ticket, worker)],
        1,
        actor: actor
      )

    assert [web_row, api_row, worker_row] = queue(plan, actor)

    assert %{repository: "web", state: :ready, reason: "work_item_ready"} = web_row
    assert %{id: id, status: "awaiting_testing", next_step: "verify"} = web_row.work_item
    assert id == web_item.id

    assert %{repository: "api", state: :waiting, reason: "approved"} = api_row
    assert api_row.work_item.id == api_item.id

    assert %{repository: "worker", state: :ready, reason: "choose_checkout", work_item: nil} =
             worker_row
  end

  test "an additional ticket on a work item counts in that work item's repository",
       %{actor: actor} do
    first = ticket("CORE-10", "First ticket")
    second = ticket("CORE-20", "Second ticket")
    api = repo("api")
    shared = work_item(second, api, "merged")
    Ash.create!(WorkItemTicket, %{ticket_id: first.id, work_item_id: shared.id})

    plan = Workflow.create_plan!("Week 1", actor: actor)
    plan = Workflow.configure_plan!(plan, [entry(first, api)], 1, actor: actor)

    assert [%{state: :waiting, reason: "production_unverified", work_item: %{id: id}}] =
             queue(plan, actor)

    assert id == shared.id
  end

  test "an item is done when its work item is Done", %{actor: actor} do
    ticket = ticket("CORE-30", "Finished ticket")
    api = repo("api")
    web = repo("web")
    work_item(ticket, api, "done")
    work_item(ticket, web, "merged")

    plan = Workflow.create_plan!("Week 2", actor: actor)

    plan =
      Workflow.configure_plan!(plan, [entry(ticket, api), entry(ticket, web)], 1, actor: actor)

    assert [%{state: :done, reason: "work_done"}, %{reason: "production_unverified"}] =
             queue(plan, actor)
  end

  test "a queued work item names its reserved checkout", %{actor: actor} do
    ticket = ticket("CORE-10", "Ticket")
    frontend = repo("frontend")
    item = work_item(ticket, frontend, "new")
    checkout = Ash.Seed.seed!(Checkout, %{path: "/tmp/plan-checkout", kind: "clone"})
    Ash.Seed.seed!(Reservation, %{work_item_id: item.id, checkout_id: checkout.id})

    plan = Workflow.create_plan!("Week 1", actor: actor)
    plan = Workflow.configure_plan!(plan, [entry(ticket, frontend)], 1, actor: actor)

    assert [%{work_item: %{checkout_id: checkout_id}}] = queue(plan, actor)
    assert checkout_id == checkout.id
  end

  test "an item names one of its repository's checkouts, or a folder without Git",
       %{actor: actor} do
    api = repo("api")
    own = checkout("api-1", api)
    no_git = checkout("empty", nil)
    first = "CORE-1" |> ticket("First") |> entry(api) |> in_checkout(own)
    second = "CORE-2" |> ticket("Second") |> entry(repo("web")) |> in_checkout(no_git)
    third = "CORE-3" |> ticket("Third") |> entry(api)

    plan = Workflow.create_plan!("Week 1", actor: actor)
    plan = Workflow.configure_plan!(plan, [first, second, third], 1, actor: actor)

    assert [first_row, second_row, third_row] = queue(plan, actor)

    assert %{
             reason: "reserve_checkout",
             checkout_status: :planned,
             checkout: %{path: "/tmp/plan-api-1"}
           } =
             first_row

    assert {first_row.checkout_id, first_row.checkout.repository_id} == {own.id, api.id}
    assert %{checkout_status: :planned, checkout: %{repository_id: nil}} = second_row
    assert second_row.checkout.id == no_git.id

    assert %{reason: "choose_checkout", checkout_id: nil, checkout: nil, checkout_status: nil} =
             third_row

    # Planning a checkout reserves nothing.
    assert Ash.count!(Reservation) == 0
  end

  test "refuses a new checkout that is missing, removed or another repository's",
       %{actor: actor} do
    api = repo("api")
    item = "CORE-1" |> ticket("First") |> entry(api)
    removed = checkout("removed", api, %{removed_at: DateTime.utc_now()})
    plan = Workflow.create_plan!("Week 1", actor: actor)

    for {checkout, expected} <- [
          {%{id: Ecto.UUID.generate()}, "checkout is no longer available"},
          {removed, "checkout is no longer available"},
          {checkout("web", repo("web")), "belongs to another repository"}
        ] do
      assert {:error, error} =
               Workflow.configure_plan(plan, [in_checkout(item, checkout)], 1, actor: actor)

      assert message(error) =~ expected
    end
  end

  test "a planned checkout may stay after it's removed or joins another repository",
       %{actor: actor} do
    api = repo("api")
    web = repo("web")
    removed = checkout("removed", api)
    cloned = checkout("cloned", nil)
    first = "CORE-1" |> ticket("First") |> entry(api) |> in_checkout(removed)
    second = "CORE-2" |> ticket("Second") |> entry(api) |> in_checkout(cloned)
    plan = Workflow.create_plan!("Week 1", actor: actor)
    plan = Workflow.configure_plan!(plan, [first, second], 1, actor: actor)
    Ash.update!(removed, %{removed_at: DateTime.utc_now()})
    Ash.update!(cloned, %{repository_id: web.id, kind: "clone"})

    plan = Workflow.configure_plan!(plan, [second, first], 2, actor: actor)

    assert [
             %{reason: "choose_checkout", checkout_status: :other_repository},
             %{reason: "choose_checkout", checkout_status: :unavailable}
           ] = queue(plan, actor)

    # Moving the item to another repository checks its checkout again.
    assert {:error, error} =
             Workflow.configure_plan(plan, [%{first | repository_id: web.id}], 3, actor: actor)

    assert message(error) =~ "checkout is no longer available"
  end

  test "the reserved checkout replaces the planned one, and other work makes an item wait",
       %{actor: actor} do
    api = repo("api")
    planned = checkout("planned", api)
    taken = checkout("taken", api)
    started = ticket("CORE-1", "Started")
    item = work_item(started, api, "new")
    Ash.Seed.seed!(Reservation, %{work_item_id: item.id, checkout_id: taken.id})
    first = started |> entry(api) |> in_checkout(planned)
    second = "CORE-2" |> ticket("Next") |> entry(api) |> in_checkout(taken)

    plan = Workflow.create_plan!("Week 1", actor: actor)
    plan = Workflow.configure_plan!(plan, [first, second], 1, actor: actor)

    assert [first_row, second_row] = queue(plan, actor)
    assert %{checkout_status: :reserved, checkout: %{path: "/tmp/plan-taken"}} = first_row
    assert first_row.checkout_id == planned.id

    assert %{state: :waiting, reason: "checkout_in_use", checkout_status: :in_use} =
             second_row
  end

  test "an item waits for prerequisite items, even of the same ticket", %{actor: actor} do
    ticket = ticket("CORE-1", "API then web")
    api = repo("api")
    work_item(ticket, api, "merged")
    first = entry(ticket, api)
    second = entry(ticket, repo("web"), [first])

    plan = Workflow.create_plan!("Week 1", actor: actor)
    plan = Workflow.configure_plan!(plan, [first, second], 1, actor: actor)

    assert [_, %{state: :waiting, reason: "dependency_unverified", depends_on: [dep]}] =
             queue(plan, actor)

    assert dep == first.id
  end

  test "rejects duplicate, missing, circular, and archived selections", %{actor: actor} do
    first = ticket("CORE-1", "First")
    second = ticket("CORE-2", "Second")
    archived = ticket("CORE-3", "Archived", true)
    api = repo("api")
    a = entry(first, api)
    b = entry(second, api)
    missing_repo = %{entry(first, api) | repository_id: Ecto.UUID.generate()}
    plan = Workflow.create_plan!("Week 1", actor: actor)

    for {entries, expected} <- [
          {[a, entry(first, api)], "once per repository"},
          {[a, %{b | id: a.id}], "must be unique"},
          {[%{a | depends_on: [b.id]}], "must be selected in this plan"},
          {[%{a | depends_on: [b.id]}, %{b | depends_on: [a.id]}], "cannot depend on itself"},
          {[%{a | depends_on: [a.id]}], "cannot depend on itself"},
          {[entry(archived, api)], "no longer available"},
          {[%{a | ticket_id: Ecto.UUID.generate()}], "no longer available"},
          {[missing_repo], "repository is no longer available"}
        ] do
      assert {:error, error} = Workflow.configure_plan(plan, entries, 1, actor: actor)
      assert message(error) =~ expected
    end

    assert Workflow.get_plan!(plan.id, actor: actor).entries == []
  end

  test "a ticket already in the plan may stay after it's archived", %{actor: actor} do
    first = ticket("CORE-1", "First")
    second = ticket("CORE-2", "Second")
    api = repo("api")
    kept = entry(first, api)
    plan = Workflow.create_plan!("Week 1", actor: actor)
    plan = Workflow.configure_plan!(plan, [kept], 1, actor: actor)
    Ash.update!(first, %{archived: true}, action: :set_archived)

    plan = Workflow.configure_plan!(plan, [kept, entry(second, api)], 2, actor: actor)
    assert [%{reason: "ticket_archived"}, %{reason: "choose_checkout"}] = queue(plan, actor)
  end

  test "a save from an older copy is refused", %{actor: actor} do
    first = ticket("CORE-1", "First")
    plan = Workflow.create_plan!("Week 1", actor: actor)
    loaded_twice = Workflow.get_plan!(plan.id, actor: actor)

    Workflow.configure_plan!(plan, [entry(first, repo("api"))], 1, actor: actor)

    # Another window still holds version 1, whether or not it reloaded the record.
    assert {:error, %Ash.Error.Invalid{errors: [%Ash.Error.Changes.StaleRecord{}]}} =
             Workflow.configure_plan(loaded_twice, [], 1, actor: actor)

    fresh = Workflow.get_plan!(plan.id, actor: actor)

    assert {:error, %Ash.Error.Invalid{errors: [%Ash.Error.Changes.StaleRecord{}]}} =
             Workflow.configure_plan(fresh, [], 1, actor: actor)

    assert [%{ticket_id: id}] = Workflow.get_plan!(plan.id, actor: actor).entries
    assert id == first.id
  end

  test "the RPC reports a stale save as stale_record, not an internal error" do
    error = Ash.Error.Changes.StaleRecord.exception(resource: "Plan", filter: %{version: 1})

    assert %{type: "stale_record", message: message} = AshRpc.Error.to_error(error)
    assert message =~ "Reload"
  end

  test "carrying an item into a new plan reuses its work item", %{actor: actor} do
    ticket = ticket("CORE-42", "Carry this")
    api = repo("api")
    item = work_item(ticket, api, "in_development")

    for name <- ~w(Previous Next) do
      plan = Workflow.create_plan!(name, actor: actor)
      plan = Workflow.configure_plan!(plan, [entry(ticket, api)], 1, actor: actor)
      assert [%{work_item: %{id: id}}] = queue(plan, actor)
      assert id == item.id
    end

    assert [%{id: id}] = Ash.read!(WorkItem)
    assert id == item.id
  end
end
