defmodule Minions.Workflow.Plan.Queue do
  @moduledoc """
  Each plan item's ticket, repository and checkout, the ticket's work item in
  that repository (primary or additional link), its prerequisites, and whether
  it's ready. Ready is advisory: it reserves nothing and starts nothing.
  Deployments aren't read from anywhere, so beta and production count once
  someone confirms them on the work item. Someone can also clear any
  prerequisite by hand.
  """

  use Ash.Resource.Calculation

  require Ash.Query

  alias Minions.Workflow.Plan.{
    Prerequisites,
    QueueCheckout,
    QueuePrerequisite,
    QueueRecords,
    QueueRow,
    QueueWorkItem,
    Suggestions
  }

  alias Minions.Workflow.{Checkout, PullRequest, Repository, Reservation, Ticket}

  @impl true
  def load(_query, _opts, _context), do: [:entries, :clearances]

  @impl true
  def calculate(plans, _opts, context) do
    entries = Enum.flat_map(plans, & &1.entries)
    tickets = entries |> Enum.map(& &1.ticket_id) |> load_tickets(context)
    repositories = entries |> Enum.map(& &1.repository_id) |> load_repositories(context)
    checkouts = entries |> checkout_ids(Map.values(tickets)) |> load_checkouts(context)

    items = Map.new(entries, &{&1.id, entry_work_item(&1, tickets[&1.ticket_id])})
    item_ids = for %{id: id} <- Map.values(items), uniq: true, do: id
    prs = load_pull_requests(item_ids, context)
    pr_states = Map.new(prs, fn {id, pr} -> {id, pr.state} end)
    heads = Map.new(prs, fn {id, pr} -> {id, pr.head_sha} end)

    opts = Ash.Context.to_opts(context)
    claims = tickets |> Map.keys() |> QueueRecords.claims(opts)
    approvals = tickets |> Map.keys() |> QueueRecords.approvals(opts)
    evidence = QueueRecords.evidence(item_ids, heads, opts)

    Enum.map(plans, fn plan ->
      Enum.map(plan.entries, fn entry ->
        entry
        |> row(
          tickets[entry.ticket_id],
          items[entry.id],
          repositories[entry.repository_id],
          checkouts,
          prerequisites(entry, plan.clearances, items, pr_states),
          Suggestions.for_entry(entry, plan.entries, tickets, items)
        )
        |> Map.merge(%{
          claim: claims[{entry.ticket_id, entry.repository_id}],
          approvals: Map.get(approvals, entry.ticket_id, []),
          evidence: Map.get(evidence, items[entry.id] && items[entry.id].id, [])
        })
      end)
    end)
  end

  # The ticket's work item in the entry's repository, its own before one linked
  # from another ticket.
  defp entry_work_item(_entry, nil), do: nil

  defp entry_work_item(entry, ticket) do
    (ticket.work_items ++ ticket.additional_work_items)
    |> Enum.filter(&(&1.repository_id == entry.repository_id))
    |> Enum.sort_by(&{&1.ticket_id != ticket.id, &1.inserted_at})
    |> List.first()
  end

  defp prerequisites(entry, clearances, items, pr_states) do
    Enum.map(entry.prerequisites, fn %{item_id: id, clears_on: clears_on} ->
      item = items[id]

      cleared =
        Enum.any?(
          clearances,
          &(&1.item_id == entry.id and &1.prerequisite_id == id and &1.clears_on == clears_on)
        )

      %QueuePrerequisite{
        item_id: id,
        clears_on: clears_on,
        met: cleared or Prerequisites.met?(clears_on, item, item && pr_states[item.id]),
        cleared: cleared
      }
    end)
  end

  # By work item id.
  defp load_pull_requests([], _context), do: %{}

  defp load_pull_requests(ids, context) do
    PullRequest
    |> Ash.Query.filter(work_item_id in ^ids)
    |> Ash.Query.select([:work_item_id, :state, :head_sha])
    |> Ash.read!(Ash.Context.to_opts(context))
    |> Map.new(&{&1.work_item_id, &1})
  end

  defp load_tickets([], _context), do: %{}

  defp load_tickets(ids, context) do
    Ticket
    |> Ash.Query.filter(id in ^Enum.uniq(ids))
    |> Ash.Query.load(
      work_items: [:active_reservation],
      additional_work_items: [:active_reservation]
    )
    |> Ash.read!(Ash.Context.to_opts(context))
    |> Map.new(&{&1.id, &1})
  end

  defp load_repositories([], _context), do: %{}

  defp load_repositories(ids, context) do
    Repository
    |> Ash.Query.filter(id in ^Enum.uniq(ids))
    |> Ash.Query.select([:id, :name])
    |> Ash.read!(Ash.Context.to_opts(context))
    |> Map.new(&{&1.id, &1.name})
  end

  # The planned checkouts and those reserved for the tickets' work items.
  defp checkout_ids(entries, tickets) do
    reserved =
      for ticket <- tickets,
          %{active_reservation: %{checkout_id: id}} <-
            ticket.work_items ++ ticket.additional_work_items,
          do: id

    entries
    |> Enum.map(& &1.checkout_id)
    |> Enum.concat(reserved)
    |> Enum.reject(&is_nil/1)
    |> Enum.uniq()
  end

  # Each checkout with whether it's reserved.
  defp load_checkouts([], _context), do: %{}

  defp load_checkouts(ids, context) do
    reserved =
      Reservation
      |> Ash.Query.filter(checkout_id in ^ids and is_nil(released_at))
      |> Ash.Query.select([:checkout_id])
      |> Ash.read!(Ash.Context.to_opts(context))
      |> MapSet.new(& &1.checkout_id)

    Checkout
    |> Ash.Query.filter(id in ^ids)
    |> Ash.Query.select([:id, :path, :title, :repository_id, :available, :removed_at])
    |> Ash.read!(Ash.Context.to_opts(context))
    |> Map.new(&{&1.id, {&1, &1.id in reserved}})
  end

  defp row(entry, ticket, item, repository, checkouts, prerequisites, suggestions) do
    item = work_item(item)
    {checkout, checkout_status} = checkout(entry, item, checkouts)
    {state, reason} = readiness(ticket, prerequisites, item, checkout_status)

    %QueueRow{
      id: entry.id,
      ticket_id: entry.ticket_id,
      identifier: ticket && ticket.identifier,
      title: ticket && ticket.title,
      url: ticket && ticket.url,
      repository_id: entry.repository_id,
      repository: repository,
      checkout_id: entry.checkout_id,
      checkout: queue_checkout(checkout),
      checkout_status: checkout_status,
      prerequisites: prerequisites,
      prerequisites_checked: entry.prerequisites_checked,
      dismissed: entry.dismissed,
      suggestions: suggestions,
      state: state,
      reason: reason,
      work_item: item
    }
  end

  # The checkout to show and its status; both nil without one.
  defp checkout(_entry, %{checkout_id: id}, checkouts) when id != nil do
    {checkout, _reserved?} = Map.fetch!(checkouts, id)
    {checkout, :reserved}
  end

  defp checkout(%{checkout_id: id} = entry, _item, checkouts) do
    case checkouts do
      %{^id => {checkout, reserved?}} ->
        {checkout, checkout_status(entry, checkout, reserved?)}

      _ ->
        {nil, nil}
    end
  end

  defp checkout_status(entry, checkout, reserved?) do
    cond do
      checkout.removed_at != nil or not checkout.available -> :unavailable
      checkout.repository_id not in [nil, entry.repository_id] -> :other_repository
      reserved? -> :in_use
      true -> :planned
    end
  end

  defp queue_checkout(nil), do: nil

  defp queue_checkout(checkout) do
    %QueueCheckout{
      id: checkout.id,
      path: checkout.path,
      title: checkout.title,
      repository_id: checkout.repository_id
    }
  end

  defp readiness(nil, _prerequisites, _item, _checkout), do: {:waiting, "ticket_missing"}

  defp readiness(%{archived: true}, _prerequisites, _item, _checkout),
    do: {:waiting, "ticket_archived"}

  defp readiness(_ticket, _prerequisites, %{status: "done"}, _checkout), do: {:done, "work_done"}

  defp readiness(_ticket, _prerequisites, %{status: "merged"} = item, _checkout) do
    if item.deployed_to == "production",
      do: {:done, "in_production"},
      else: {:waiting, "production_unverified"}
  end

  defp readiness(_ticket, prerequisites, item, checkout) do
    if Enum.all?(prerequisites, & &1.met),
      do: next(item, checkout),
      else: {:waiting, "prerequisites_unmet"}
  end

  defp next(nil, :planned), do: {:ready, "reserve_checkout"}
  defp next(nil, :in_use), do: {:waiting, "checkout_in_use"}
  defp next(nil, _checkout), do: {:ready, "choose_checkout"}
  defp next(item, _checkout), do: readiness(item)

  defp readiness(%{next_step: step}) when step != nil, do: {:ready, "work_item_ready"}
  defp readiness(%{status: "approved", testing: "passed"}), do: {:waiting, "approved"}

  defp readiness(%{status: status}) do
    cond do
      status == "awaiting_human_approval" -> {:waiting, "human_approval"}
      status == "awaiting_reviews" -> {:waiting, "review_pending"}
      status in ["ready_for_qa", "in_qa"] -> {:waiting, "qa_pending"}
      true -> {:waiting, "work_item_in_progress"}
    end
  end

  defp work_item(nil), do: nil

  defp work_item(item) do
    %QueueWorkItem{
      id: item.id,
      branch: item.branch,
      status: item.status,
      testing: item.testing,
      next_step: next_step(item.status, item.testing),
      deployed_to: item.deployed_to,
      checkout_id: item.active_reservation && item.active_reservation.checkout_id
    }
  end

  defp next_step(status, _) when status in ["new", "ready"], do: "prepare_implementation"
  defp next_step("awaiting_testing", _), do: "verify"
  defp next_step("ready_for_review", "passed"), do: "request_review"
  defp next_step("reviews_returned", _), do: "triage_review"
  defp next_step(_, _), do: nil
end
