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

  test "defaults to a name derived from the working directory" do
    Application.delete_env(:minions, :tmux_socket)

    expected =
      "minions-" <>
        String.slice(Base.encode16(:crypto.hash(:sha256, File.cwd!()), case: :lower), 0, 12)

    assert Runtime.socket() == expected
  end

  test "uses the configured name when set" do
    Application.put_env(:minions, :tmux_socket, "minions-72a5e8eaf7ce")

    assert Runtime.socket() == "minions-72a5e8eaf7ce"
    assert Runtime.attach_command("s") == "tmux -L minions-72a5e8eaf7ce attach-session -t s"
  end
end
