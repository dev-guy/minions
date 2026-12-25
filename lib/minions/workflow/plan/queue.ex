defmodule Minions.Workflow.Plan.Queue do
  @moduledoc """
  Each plan item's ticket, repository and checkout, the ticket's work item in
  that repository (primary or additional link), and whether it's ready. Ready is
  advisory: it reserves nothing and starts nothing. Production evidence isn't
  connected, so a merged work item or a prerequisite never counts as shipped.
  """

  use Ash.Resource.Calculation

  require Ash.Query

  alias Minions.Workflow.Plan.{QueueCheckout, QueueRow, QueueWorkItem}
  alias Minions.Workflow.{Checkout, Repository, Reservation, Ticket}

  @impl true
  def load(_query, _opts, _context), do: [:entries]

  @impl true
  def calculate(plans, _opts, context) do
    entries = Enum.flat_map(plans, & &1.entries)
    tickets = entries |> Enum.map(& &1.ticket_id) |> load_tickets(context)
    repositories = entries |> Enum.map(& &1.repository_id) |> load_repositories(context)
    checkouts = entries |> checkout_ids(Map.values(tickets)) |> load_checkouts(context)

    Enum.map(plans, fn plan ->
      Enum.map(plan.entries, fn entry ->
        row(
          entry,
          Map.get(tickets, entry.ticket_id),
          Map.get(repositories, entry.repository_id),
          checkouts
        )
      end)
    end)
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

  defp row(entry, nil, repository, checkouts),
    do:
      base(
        entry,
        %{identifier: nil, title: nil, url: nil},
        repository,
        checkout(entry, nil, checkouts),
        nil,
        :waiting,
        "ticket_missing"
      )

  defp row(entry, ticket, repository, checkouts) do
    item =
      (ticket.work_items ++ ticket.additional_work_items)
      |> Enum.filter(&(&1.repository_id == entry.repository_id))
      |> Enum.sort_by(&{&1.ticket_id != ticket.id, &1.inserted_at})
      |> List.first()
      |> work_item()

    checkout = checkout(entry, item, checkouts)
    {_, checkout_status} = checkout
    {state, reason} = readiness(ticket.archived, entry.depends_on, item, checkout_status)
    base(entry, ticket, repository, checkout, item, state, reason)
  end

  defp base(entry, ticket, repository, {checkout, checkout_status}, item, state, reason) do
    %QueueRow{
      id: entry.id,
      ticket_id: entry.ticket_id,
      identifier: ticket.identifier,
      title: ticket.title,
      url: ticket.url,
      repository_id: entry.repository_id,
      repository: repository,
      checkout_id: entry.checkout_id,
      checkout: queue_checkout(checkout),
      checkout_status: checkout_status,
      depends_on: entry.depends_on,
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

  defp readiness(true, _deps, _item, _checkout), do: {:waiting, "ticket_archived"}
  defp readiness(false, [_ | _], _item, _checkout), do: {:waiting, "dependency_unverified"}
  defp readiness(false, [], nil, :planned), do: {:ready, "reserve_checkout"}
  defp readiness(false, [], nil, :in_use), do: {:waiting, "checkout_in_use"}
  defp readiness(false, [], nil, _checkout), do: {:ready, "choose_checkout"}
  defp readiness(false, [], item, _checkout), do: readiness(item)

  defp readiness(%{status: "done"}), do: {:done, "work_done"}
  defp readiness(%{status: "merged"}), do: {:waiting, "production_unverified"}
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
      checkout_id: item.active_reservation && item.active_reservation.checkout_id
    }
  end

  defp next_step(status, _) when status in ["new", "ready"], do: "prepare_implementation"
  defp next_step("awaiting_testing", _), do: "verify"
  defp next_step("ready_for_review", "passed"), do: "request_review"
  defp next_step("reviews_returned", _), do: "triage_review"
  defp next_step(_, _), do: nil
end
