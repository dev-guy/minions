defmodule Minions.TerminalDropsTest do
  use ExUnit.Case, async: false
  alias Minions.TerminalDrops

  setup do
    root = Path.join(System.tmp_dir!(), "drops-test-#{System.unique_integer([:positive])}")
    previous = Application.get_env(:minions, :terminal_drops_dir)
    Application.put_env(:minions, :terminal_drops_dir, root)

    on_exit(fn ->
      if previous,
        do: Application.put_env(:minions, :terminal_drops_dir, previous),
        else: Application.delete_env(:minions, :terminal_drops_dir)

      File.rm_rf(root)
    end)

    source = Path.join(root <> "-source", "upload")
    File.mkdir_p!(Path.dirname(source))
    File.write!(source, "data")
    on_exit(fn -> File.rm_rf(Path.dirname(source)) end)
    %{root: root, source: source}
  end

  test "copies older than a day are deleted; newer ones stay", %{source: source} do
    {:ok, old} = TerminalDrops.store(source, "old.png")
    {:ok, new} = TerminalDrops.store(source, "new.png")
    now = System.os_time(:second)
    File.touch!(Path.dirname(old), now - 25 * 60 * 60)
    File.touch!(Path.dirname(new), now - 23 * 60 * 60)

    TerminalDrops.prune()

    refute File.exists?(Path.dirname(old))
    assert File.read!(new) == "data"
  end

  test "a missing folder is nothing to clean" do
    assert TerminalDrops.prune() == :ok
  end

  test "the cleanup runs when it starts", %{source: source} do
    {:ok, old} = TerminalDrops.store(source, "old.png")
    File.touch!(Path.dirname(old), System.os_time(:second) - 2 * 24 * 60 * 60)

    {:ok, pid} = GenServer.start_link(TerminalDrops, nil)
    # A call returns only after the startup cleanup has run.
    _ = :sys.get_state(pid)
    GenServer.stop(pid)

    refute File.exists?(Path.dirname(old))
  end
end
