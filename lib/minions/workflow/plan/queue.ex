defmodule Minions.Workflow.Plan.Queue do
  @moduledoc """
  Each plan item's ticket, repository, the ticket's work item in that
  repository (primary or additional link), and whether it's ready. Ready is
  advisory: it reserves nothing and starts nothing. Production evidence isn't
  connected, so a merged work item or a prerequisite never counts as shipped.
  """

  use Ash.Resource.Calculation

  require Ash.Query

  alias Minions.Workflow.Plan.{QueueRow, QueueWorkItem}
  alias Minions.Workflow.{Repository, Ticket}

  @impl true
  def load(_query, _opts, _context), do: [:entries]

  @impl true
  def calculate(plans, _opts, context) do
    entries = Enum.flat_map(plans, & &1.entries)
    tickets = entries |> Enum.map(& &1.ticket_id) |> load_tickets(context)
    repositories = entries |> Enum.map(& &1.repository_id) |> load_repositories(context)

    Enum.map(plans, fn plan ->
      Enum.map(plan.entries, fn entry ->
        row(
          entry,
          Map.get(tickets, entry.ticket_id),
          Map.get(repositories, entry.repository_id)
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

  defp row(entry, nil, repository),
    do:
      base(
        entry,
        %{identifier: nil, title: nil, url: nil},
        repository,
        nil,
        :waiting,
        "ticket_missing"
      )

  defp row(entry, ticket, repository) do
    item =
      (ticket.work_items ++ ticket.additional_work_items)
      |> Enum.filter(&(&1.repository_id == entry.repository_id))
      |> Enum.sort_by(&{&1.ticket_id != ticket.id, &1.inserted_at})
      |> List.first()
      |> work_item()

    {state, reason} = readiness(ticket.archived, entry.depends_on, item)
    base(entry, ticket, repository, item, state, reason)
  end

  defp base(entry, ticket, repository, item, state, reason) do
    %QueueRow{
      id: entry.id,
      ticket_id: entry.ticket_id,
      identifier: ticket.identifier,
      title: ticket.title,
      url: ticket.url,
      repository_id: entry.repository_id,
      repository: repository,
      depends_on: entry.depends_on,
      state: state,
      reason: reason,
      work_item: item
    }
  end

  defp readiness(true, _deps, _item), do: {:waiting, "ticket_archived"}
  defp readiness(false, [_ | _], _item), do: {:waiting, "dependency_unverified"}
  defp readiness(false, [], nil), do: {:ready, "choose_checkout"}
  defp readiness(false, [], %{status: "done"}), do: {:done, "work_done"}
  defp readiness(false, [], %{status: "merged"}), do: {:waiting, "production_unverified"}
  defp readiness(false, [], %{next_step: step}) when step != nil, do: {:ready, "work_item_ready"}

  defp readiness(false, [], %{status: "approved", testing: "passed"}),
    do: {:waiting, "approved"}

  defp readiness(false, [], %{status: status}) do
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
