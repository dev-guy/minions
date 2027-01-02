defmodule Minions.Agents.RuntimeSocketTest do
  use ExUnit.Case, async: false
  alias Minions.Agents.Runtime

  setup do
    previous = Application.fetch_env(:minions, :tmux_socket)

    on_exit(fn ->
      case previous do
        {:ok, value} -> Application.put_env(:minions, :tmux_socket, value)
        :error -> Application.delete_env(:minions, :tmux_socket)
      end
    end)
  end

  test "defaults to a stable name derived from the install folder" do
    Application.put_env(:minions, :tmux_socket, nil)

    assert Runtime.socket() =~ ~r/\Aminions-[0-9a-f]{12}\z/
    assert Runtime.socket() == Runtime.socket()
  end

  test "uses the configured name when set" do
    Application.put_env(:minions, :tmux_socket, "minions-72a5e8eaf7ce")

    assert Runtime.socket() == "minions-72a5e8eaf7ce"
    assert Runtime.attach_command("s") == "tmux -L minions-72a5e8eaf7ce attach-session -t s"
  end

  test "an unset or empty MINIONS_TMUX_SOCKET configures no name" do
    assert Runtime.configured_socket(nil) == nil
    assert Runtime.configured_socket("") == nil
  end

  test "a single path segment is accepted" do
    assert Runtime.configured_socket("minions-72a5e8eaf7ce") == "minions-72a5e8eaf7ce"
    assert Runtime.configured_socket("my.server_1") == "my.server_1"
  end

  @tag skip: is_nil(System.find_executable("tmux"))
  test "session_state tells a missing session from an unreachable server" do
    socket = "minions-state-test-#{System.unique_integer([:positive])}"
    Application.put_env(:minions, :tmux_socket, socket)
    assert Runtime.session_state("probe") == :unreachable

    {_, 0} =
      System.cmd("tmux", ["-L", socket, "-f", "/dev/null", "new-session", "-d", "-s", "probe"])

    on_exit(fn -> System.cmd("tmux", ["-L", socket, "kill-server"], stderr_to_stdout: true) end)

    assert Runtime.session_state("probe") == :alive
    assert Runtime.session_state("missing") == :gone
  end

  @tag skip: is_nil(System.find_executable("tmux"))
  test "with no server answering, only a restart or a reached session counts as ended" do
    Application.put_env(
      :minions,
      :tmux_socket,
      "minions-unreachable-#{System.unique_integer([:positive])}"
    )

    assert %DateTime{} = booted_at = Runtime.booted_at()
    before_boot = DateTime.add(booted_at, -60)

    # A wrong socket must not end a session started since the machine booted.
    refute Runtime.ended?("probe", DateTime.utc_now())
    assert Runtime.ended?("probe", DateTime.utc_now(), true)
    assert Runtime.ended?("probe", before_boot)
  end

  test "recent output counts a session when any of its windows printed within the window" do
    output = "quiet\t100\nbusy\t95\nbusy\t194\nedge\t190\nbad\tx\nnone\n"

    assert Runtime.recent_output(output, 196, 6) == MapSet.new(["busy", "edge"])
    assert Runtime.recent_output("", 196, 6) == MapSet.new()
  end

  @tag skip: is_nil(System.find_executable("tmux"))
  test "recent output reads window activity from the server" do
    socket = "minions-activity-test-#{System.unique_integer([:positive])}"
    Application.put_env(:minions, :tmux_socket, socket)
    assert Runtime.recent_output(6) == MapSet.new()

    {_, 0} =
      System.cmd("tmux", ["-L", socket, "-f", "/dev/null", "new-session", "-d", "-s", "probe"])

    on_exit(fn -> System.cmd("tmux", ["-L", socket, "kill-server"], stderr_to_stdout: true) end)

    assert MapSet.member?(Runtime.recent_output(6), "probe")
  end

  test "a session with any exited pane is not reported as running" do
    output = "live\t0\nmixed\t0\nmixed\t1\nended\t1\nnone\n"

    assert Runtime.pane_states(output) == %{"live" => true, "mixed" => false, "ended" => false}
    assert Runtime.pane_states("") == %{}
  end

  @tag skip: is_nil(System.find_executable("tmux"))
  test "pane states tell running from exited sessions on the server" do
    socket = "minions-panes-test-#{System.unique_integer([:positive])}"
    Application.put_env(:minions, :tmux_socket, socket)
    assert Runtime.pane_states() == %{}

    {_, 0} =
      System.cmd("tmux", ["-L", socket, "-f", "/dev/null", "new-session", "-d", "-s", "probe"])

    on_exit(fn -> System.cmd("tmux", ["-L", socket, "kill-server"], stderr_to_stdout: true) end)

    assert Runtime.pane_states() == %{"probe" => true}
  end

  test "a name that is not a single path segment is rejected" do
    for value <- [".", "..", "../evil", "a/b", "has space", "tab\tname", "é"] do
      assert_raise ArgumentError, fn -> Runtime.configured_socket(value) end
    end
  end
end
