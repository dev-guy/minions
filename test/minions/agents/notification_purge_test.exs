defmodule Minions.Agents.NotificationPurgeTest do
  use Minions.DataCase, async: false

  alias Minions.Agents.{Notification, NotificationPurge}
  alias Minions.Workflow.{Commands, InboxSettings}

  setup do
    %{owner: Ash.Seed.seed!(Minions.Accounts.User, %{email: "purge@example.test"})}
  end

  defp item(owner, days_ago, now, attrs \\ %{}) do
    at = DateTime.add(now, -days_ago * 86_400)

    Ash.Seed.seed!(
      Notification,
      Map.merge(
        %{
          event_id: Ash.UUID.generate(),
          schema_version: 1,
          provider: "codex",
          harness: "codex",
          kind: "response_finished",
          launch_id: Ash.UUID.generate(),
          provider_session_id: "session-1",
          occurred_at: at,
          received_at: at,
          owner_id: owner.id
        },
        attrs
      )
    )
  end

  defp ids, do: Notification |> Ash.read!(authorize?: false) |> MapSet.new(& &1.id)

  test "settings default to a 60-day retention purged daily, and saves validate" do
    assert InboxSettings.current() == %{
             purge_interval_hours: 24,
             retention_days: 60,
             last_purged_at: nil
           }

    assert {:ok, %{purge_interval_hours: 6, retention_days: 30}} =
             InboxSettings.save(%{purge_interval_hours: 6, retention_days: 30})

    for invalid <- [
          %{purge_interval_hours: 0, retention_days: 30},
          %{purge_interval_hours: 169, retention_days: 30},
          %{purge_interval_hours: 6, retention_days: 0},
          %{purge_interval_hours: 6, retention_days: 3651}
        ] do
      assert {:error, _} = InboxSettings.save(invalid)
    end

    assert %{purge_interval_hours: 6, retention_days: 30} = InboxSettings.current()
  end

  test "settings actions require sign-in", %{owner: owner} do
    values = %{purge_interval_hours: 12, retention_days: 90}

    assert {:error, %Ash.Error.Forbidden{}} =
             Commands
             |> Ash.ActionInput.for_action(:update_inbox_settings, values)
             |> Ash.run_action()

    assert {:ok, %{retention_days: 90}} =
             Commands
             |> Ash.ActionInput.for_action(:update_inbox_settings, values, actor: owner)
             |> Ash.run_action()

    assert {:ok, %{purge_interval_hours: 12}} =
             Commands
             |> Ash.ActionInput.for_action(:inbox_settings, %{}, actor: owner)
             |> Ash.run_action()
  end

  test "deletes items older than the retention period, open or closed", %{owner: owner} do
    now = DateTime.utc_now()
    old_open = item(owner, 61, now)
    old_closed = item(owner, 90, now, %{closed_at: now, close_reason: "dismissed"})
    recent = item(owner, 59, now)

    assert {:ok, :purged} = NotificationPurge.run(now)
    assert ids() == MapSet.new([recent.id])
    refute old_open.id in ids() or old_closed.id in ids()
    assert InboxSettings.current().last_purged_at == now
  end

  test "runs once per saved interval and reads new settings each time", %{owner: owner} do
    now = DateTime.utc_now()
    assert {:ok, _} = InboxSettings.save(%{purge_interval_hours: 2, retention_days: 60})
    assert {:ok, :purged} = NotificationPurge.run(now)

    stale = item(owner, 61, now)
    assert {:ok, :not_due} = NotificationPurge.run(DateTime.add(now, 2 * 3600 - 1))
    assert stale.id in ids()

    assert {:ok, :purged} = NotificationPurge.run(DateTime.add(now, 2 * 3600))
    refute stale.id in ids()

    # A shorter retention applies on the next due run.
    keep = item(owner, 20, now)
    assert {:ok, _} = InboxSettings.save(%{purge_interval_hours: 1, retention_days: 10})
    assert {:ok, :purged} = NotificationPurge.run(DateTime.add(now, 3 * 3600))
    refute keep.id in ids()
  end

  test "the purge is not open to the browser", %{owner: owner} do
    item = item(owner, 1, DateTime.utc_now())

    assert {:error, %Ash.Error.Forbidden{}} =
             item |> Ash.Changeset.for_destroy(:purge, %{}, actor: owner) |> Ash.destroy()
  end

  test "the cron job purges even while nobody is signed in", %{owner: owner} do
    old = item(owner, 61, DateTime.utc_now())
    Minions.Activity.touch(0)
    refute Minions.Activity.recent?()
    assert :ok = NotificationPurge.perform(%Oban.Job{})
    refute old.id in ids()
  end
end
