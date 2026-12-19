defmodule Minions.Workflow.CheckoutTableTest do
  use Minions.DataCase, async: true

  alias Minions.Agents.Actions
  alias Minions.Workflow.{Checkout, Repository, Store}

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
end
