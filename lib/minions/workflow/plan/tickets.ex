defmodule Minions.Workflow.Plan.Tickets do
  @moduledoc """
  The plan's tickets in the plan's order, once each however many repositories
  they change. Tickets minions no longer tracks are left out.
  """

  use Ash.Resource.Calculation

  require Ash.Query

  alias Minions.Workflow.Plan.TicketSummary
  alias Minions.Workflow.Ticket

  @impl true
  def load(_query, _opts, _context), do: [:entries]

  @impl true
  def calculate(plans, _opts, context) do
    tickets =
      plans |> Enum.flat_map(&ticket_ids/1) |> Enum.uniq() |> load_tickets(context)

    Enum.map(plans, fn plan ->
      for id <- ticket_ids(plan), ticket = tickets[id], do: ticket
    end)
  end

  defp ticket_ids(plan), do: plan.entries |> Enum.map(& &1.ticket_id) |> Enum.uniq()

  defp load_tickets([], _context), do: %{}

  defp load_tickets(ids, context) do
    Ticket
    |> Ash.Query.filter(id in ^ids)
    |> Ash.Query.select([:id, :identifier, :title, :url])
    |> Ash.read!(Ash.Context.to_opts(context))
    |> Map.new(
      &{&1.id, %TicketSummary{id: &1.id, identifier: &1.identifier, title: &1.title, url: &1.url}}
    )
  end
end
