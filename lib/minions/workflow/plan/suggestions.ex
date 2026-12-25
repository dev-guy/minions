defmodule Minions.Workflow.Plan.Suggestions do
  @moduledoc """
  Items of the same plan that may be missing prerequisites: Linear says the
  ticket is blocked by theirs, or the ticket's title or description names it.
  Leaves out a ticket the item already waits for, one that would make a loop,
  finished work, and what someone dismissed.
  """

  alias Minions.Workflow.Plan.{Prerequisites, QueueSuggestion}

  @doc "`tickets` is by ticket id; `items` is each plan item's work item, by plan item id."
  def for_entry(entry, entries, tickets, items) do
    ticket = tickets[entry.ticket_id]

    if is_nil(ticket) or done?(items[entry.id]) do
      []
    else
      graph = Prerequisites.graph(entries)
      waits_for = graph[entry.id]
      covered = for other <- entries, other.id in waits_for, do: other.ticket_id

      for other <- entries,
          other.ticket_id not in [entry.ticket_id | covered],
          other.id not in entry.dismissed,
          not done?(items[other.id]),
          not same_work?(items[entry.id], items[other.id]),
          other_ticket = tickets[other.ticket_id],
          source = source(ticket, other_ticket.identifier),
          not Prerequisites.reaches?(graph, other.id, entry.id),
          do: %QueueSuggestion{item_id: other.id, source: source}
    end
  end

  defp done?(item), do: match?(%{status: "done"}, item)

  # One work item can carry both tickets.
  defp same_work?(%{id: id}, %{id: id}), do: true
  defp same_work?(_, _), do: false

  defp source(ticket, identifier) do
    cond do
      identifier in (ticket.blocked_by || []) -> :blocked_by
      mentions?(ticket, identifier) -> :mentioned
      true -> nil
    end
  end

  # CORE-1 isn't named by CORE-12 or by XCORE-1.
  defp mentions?(ticket, identifier) do
    Regex.match?(
      ~r/(?<![\w-])#{Regex.escape(identifier)}(?!\w)/iu,
      "#{ticket.title}\n#{ticket.description}"
    )
  end
end
