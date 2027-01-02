defmodule Minions.Workflow.CheckoutTableTest do
  use Minions.DataCase, async: true

  alias Minions.Agents.Actions

  alias Minions.Workflow.{
    Checkout,
    Repository,
    Reservation,
    ScanRoot,
    Store,
    Ticket,
    WorkItem,
    WorkItemTicket
  }

  test "projection filters and sorts before slicing and locates an evicted checkout" do
    actor = Ash.Seed.seed!(Minions.Accounts.User, %{email: "checkout-table@example.test"})
    repo = Store.create(Repository, %{name: "Example", remote: "https://example.test/repo.git"})

    checkouts =
      for n <- 1..81 do
        Store.create(Checkout, %{
          path: "/example/checkout-#{n}",
          kind: "clone",
          repository_id: repo.id,
          branch: "chapter-#{n}",
          dirty: rem(n, 2) == 1,
          pr_url: "https://example.test/pull/#{n}",
          pr_number: n,
          pr_state: "OPEN",
          pr_draft: false
        })
      end

    options = %{
      "view" => "pullRequests",
      "filters" => %{"git" => ["uncommitted"], "prStatus" => ["Open"]},
      "sort" => [%{"key" => "number", "descending" => true}]
    }

    assert {:ok, %{count: 41, total: 81, hasMore: true, results: first, snapshot: version}} =
             Actions.run("checkout_table", options, actor)

    assert {:ok, %{hasMore: false, results: second, snapshot: ^version}} =
             Actions.run(
               "checkout_table",
               Map.merge(options, %{"offset" => 25, "snapshot" => version}),
               actor
             )

    assert Enum.map(first ++ second, & &1["pullRequest"].number) == Enum.to_list(81..1//-2)

    assert [
             %{
               "prStatus" => "Open",
               "gitStatuses" => ["uncommitted"],
               "checkoutName" => "checkout-81"
             }
             | _
           ] = first

    target = hd(checkouts).id

    assert {:ok, %{offset: 25, snapshot: ^version}} =
             Actions.run(
               "checkout_table",
               Map.merge(options, %{"locate" => target, "snapshot" => version}),
               actor
             )

    assert {:ok, %{offset: nil}} =
             Actions.run(
               "checkout_table",
               Map.put(options, "locate", Enum.at(checkouts, 1).id),
               actor
             )
  end

  test "the sessions filter counts any account's open agent sessions and shells" do
    [actor, other] =
      for name <- ~w(mine other),
          do: Ash.Seed.seed!(Minions.Accounts.User, %{email: "#{name}@example.test"})

    [_empty, closed, agent, shell] =
      for name <- ~w(empty closed agent shell),
          do: Store.create(Checkout, %{path: "/example/#{name}", kind: "clone"})

    for {resource, checkout, attrs} <- [
          {Minions.Agents.Session, closed, %{closed_at: DateTime.utc_now()}},
          {Minions.Agents.Session, agent, %{}},
          {Minions.Agents.ShellSession, shell, %{name: "Shell"}}
        ] do
      Ash.Seed.seed!(
        resource,
        Map.merge(attrs, %{
          tmux_name: "test-#{checkout.id}",
          checkout_id: checkout.id,
          owner_id: other.id
        })
      )
    end

    names = fn sessions ->
      {:ok, %{results: rows}} =
        Actions.run(
          "checkout_table",
          %{
            "view" => "checkouts",
            "filters" => %{"sessions" => sessions},
            "sort" => [%{"key" => "checkout", "descending" => false}]
          },
          actor
        )

      Enum.map(rows, & &1["checkoutName"])
    end

    assert names.("some") == ~w(agent shell)
    assert names.("none") == ~w(closed empty)
    assert names.("") == ~w(agent closed empty shell)

    for checkout <- [agent, closed],
        do: Store.create(ScanRoot, %{path: checkout.path})

    # No session can start in a folder without a checkout record.
    Store.create(ScanRoot, %{path: "/example"})

    roots = fn args ->
      ScanRoot
      |> Ash.Query.for_read(:page, args)
      |> Ash.read!(page: [limit: 25, count: true])
      |> Map.fetch!(:results)
      |> Enum.map(& &1.path)
    end

    assert roots.(%{has_session: true}) == ["/example/agent"]
    assert roots.(%{has_session: false}) == ["/example", "/example/closed"]
    assert roots.(%{}) == ["/example", "/example/agent", "/example/closed"]
    assert roots.(%{descending: true}) == Enum.reverse(roots.(%{}))
    assert roots.(%{name: "AGE"}) == ["/example/agent"]
    assert roots.(%{name: "example", has_session: false}) == ["/example", "/example/closed"]
    assert roots.(%{name: "%"}) == []
    assert roots.(%{name: ""}) == roots.(%{})

    repo = Store.create(Repository, %{name: "Example", remote: "https://example.test/repo.git"})

    [primary, additional, idle, _unreserved] =
      for n <- 1..4,
          do: Store.create(Ticket, %{linear_id: "T-#{n}", identifier: "T-#{n}", title: "Ticket"})

    [item, _] =
      for {ticket, checkout} <- [{primary, shell}, {idle, closed}] do
        item =
          Store.create(WorkItem, %{
            ticket_id: ticket.id,
            repository_id: repo.id,
            status: "in_development"
          })

        Store.create(Reservation, %{work_item_id: item.id, checkout_id: checkout.id})
        item
      end

    Store.create(WorkItemTicket, %{work_item_id: item.id, ticket_id: additional.id})

    tickets = fn args ->
      Ticket
      |> Ash.Query.for_read(:list, args)
      |> Ash.read!(page: [limit: 25, count: true])
      |> Map.fetch!(:results)
      |> Enum.map(& &1.identifier)
    end

    assert tickets.(%{has_session: true}) == ~w(T-1 T-2)
    assert tickets.(%{has_session: false}) == ~w(T-3 T-4)
    assert length(tickets.(%{})) == 4
  end
end
