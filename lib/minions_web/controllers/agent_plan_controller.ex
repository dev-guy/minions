defmodule MinionsWeb.AgentPlanController do
  @moduledoc """
  Plans for coordinators: reading a queue, claiming a step and recording
  evidence. Approvals, clearing prerequisites and confirming deployments are a
  person's to give, so there are no routes for them.
  """

  use MinionsWeb, :controller

  alias Minions.Workflow
  alias Minions.Workflow.Coordination

  def index(conn, _params) do
    plans = Workflow.list_plans!(%{active: true}, actor: actor(conn))
    json(conn, %{plans: Enum.map(plans, &Map.take(&1, [:id, :name, :cycles]))})
  end

  def show(conn, %{"id" => id}) do
    respond(conn, fn ->
      plan = plan(conn, id)

      plan
      |> Map.take([:id, :name, :active, :cycles, :version])
      |> Map.put(:items, Enum.map(plan.queue, &item/1))
    end)
  end

  def claim(conn, %{"id" => id, "item_id" => item_id} = params) do
    respond(conn, fn ->
      claim =
        Coordination.claim(
          conn.assigns.agent_token,
          row(conn, id, item_id),
          params["holder"],
          params["minutes"]
        )

      Map.take(claim, [:holder, :expires_at])
    end)
  end

  def release(conn, %{"id" => id, "item_id" => item_id} = params) do
    respond(conn, fn ->
      :ok =
        Coordination.release(conn.assigns.agent_token, row(conn, id, item_id), params["holder"])

      %{released: true}
    end)
  end

  def record_evidence(conn, %{"id" => id, "item_id" => item_id} = params) do
    respond(conn, fn ->
      evidence =
        Coordination.record_evidence(conn.assigns.agent_token, row(conn, id, item_id), params)

      Map.take(evidence, [:id, :commit, :environment, :result, :recorded_by])
    end)
  end

  defp actor(conn), do: conn.assigns.agent_token.user

  defp plan(conn, id) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         {:ok, plan} <- Workflow.get_plan(id, load: [:queue], actor: actor(conn)) do
      plan
    else
      _ -> Workflow.Store.fail("not_found", "There is no such plan.")
    end
  end

  defp row(conn, id, item_id) do
    Enum.find(plan(conn, id).queue, &(&1.id == item_id)) ||
      Workflow.Store.fail("not_found", "There is no such item in this plan.")
  end

  defp respond(conn, fun) do
    json(conn, fun.())
  rescue
    error in Workflow.Error ->
      refuse(conn, status(error.code), error.code, error.detail)

    error in Ash.Error.Invalid ->
      refuse(conn, 422, "invalid", Enum.map_join(error.errors, " ", &invalid/1))
  end

  defp status("not_found"), do: 404
  defp status("claimed"), do: 409
  defp status(_code), do: 422

  defp refuse(conn, status, code, message),
    do: conn |> put_status(status) |> json(%{error: %{code: code, message: message}})

  defp invalid(%{field: field}) when not is_nil(field), do: "#{field} is missing or invalid."
  defp invalid(_error), do: "The request is invalid."

  defp item(row) do
    row
    |> Map.take([
      :id,
      :identifier,
      :title,
      :url,
      :repository,
      :state,
      :reason,
      :checkout_status,
      :prerequisites_checked
    ])
    |> Map.merge(%{
      checkout: fields(row.checkout, [:id, :path, :title]),
      work_item:
        fields(row.work_item, [:id, :branch, :status, :testing, :next_step, :deployed_to]),
      claim: fields(row.claim, [:holder, :expires_at]),
      prerequisites: fields(row.prerequisites, [:item_id, :clears_on, :met, :cleared]),
      suggestions: fields(row.suggestions, [:item_id, :source]),
      approvals: fields(row.approvals, [:step, :granted_by, :granted_at]),
      evidence:
        fields(row.evidence, [
          :commit,
          :environment,
          :result,
          :summary,
          :links,
          :recorded_by,
          :recorded_at,
          :current
        ])
    })
  end

  defp fields(nil, _keys), do: nil
  defp fields(records, keys) when is_list(records), do: Enum.map(records, &fields(&1, keys))
  defp fields(record, keys), do: Map.take(record, keys)
end
