defmodule Minions.Agents.NotificationPurge do
  @moduledoc """
  Deletes inbox items that occurred longer ago than Settings → Inbox keeps them,
  whether or not they were dismissed. Cron checks every minute; the purge itself
  runs once per saved interval, and keeps running while nobody is signed in.
  """
  use Oban.Worker, queue: :maintenance, max_attempts: 3, unique: [period: 60]

  require Ash.Query
  alias Minions.Agents.Notification
  alias Minions.Workflow.InboxSettings

  @impl true
  def perform(_job) do
    case run() do
      {:ok, _} -> :ok
      error -> error
    end
  end

  @doc "Purges when the saved interval has passed. Returns `{:ok, :purged}` or `{:ok, :not_due}`."
  def run(now \\ DateTime.utc_now()) do
    settings = InboxSettings.current()

    if due?(settings, now), do: purge(settings.retention_days, now), else: {:ok, :not_due}
  end

  defp due?(%{last_purged_at: nil}, _now), do: true

  defp due?(%{last_purged_at: at, purge_interval_hours: hours}, now),
    do: DateTime.diff(now, at) >= hours * 3600

  def purge(retention_days, now \\ DateTime.utc_now()) do
    cutoff = DateTime.add(now, -retention_days * 86_400)

    result =
      Notification
      |> Ash.Query.filter(occurred_at < ^cutoff)
      |> Ash.bulk_destroy(:purge, %{},
        authorize?: false,
        strategy: [:atomic, :stream],
        return_records?: false
      )

    case result do
      %Ash.BulkResult{status: :success} ->
        :ok = InboxSettings.record_purge(now)
        {:ok, :purged}

      %Ash.BulkResult{errors: errors} ->
        {:error, Ash.Error.to_error_class(errors)}
    end
  end
end
