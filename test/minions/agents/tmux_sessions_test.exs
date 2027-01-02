defmodule Minions.Agents.TmuxSessionsTest do
  use Minions.DataCase, async: false
  alias Minions.Agents.{Actions, TmuxSessions}

  setup do
    owner = Ash.Seed.seed!(Minions.Accounts.User, %{email: "tmux-owner@example.test"})
    Application.put_env(:minions, :tmux_socket_paths, ["/tmp/test-default", "/tmp/test-minions"])

    on_exit(fn ->
      Application.delete_env(:minions, :tmux_socket_paths)
      Application.delete_env(:minions, :tmux_command)
      Application.delete_env(:minions, :tmux_socket_roots)
    end)

    %{owner: owner}
  end

  test "lists sessions across servers, grouping their panes and preserving paths" do
    Application.put_env(:minions, :tmux_command, fn "tmux", args, _ ->
      case args do
        ["-S", "/tmp/test-default", "list-panes" | _] ->
          {"$0\twork\t123\t1\t1700000000\t0\tcodex\t/tmp/my project\n$0\twork\t123\t1\t1700000000\t0\tzsh\t/tmp/other",
           0}

        ["-S", "/tmp/test-minions", "list-panes" | _] ->
          {"$0\told\t456\t0\t1700000000\t1\tpython\t/tmp/ended", 0}
      end
    end)

    %{sessions: sessions} = TmuxSessions.list()
    assert length(sessions) == 2
    work = Enum.find(sessions, &(&1.name == "work"))
    assert work.panes == 2
    assert work.checkout == "/tmp/my project, /tmp/other"
    assert work.attached
    assert work.status == "Running"
    assert work.last_activity_at == "2023-11-14T22:13:20Z"
    assert Enum.find(sessions, &(&1.name == "old")).status == "Stopped"
  end

  test "live table applies snapshot filters and sorting before paging", %{owner: owner} do
    panes =
      for n <- 1..81 do
        "$#{n}\tsession-#{n}\t123\t0\t1700000000\t#{rem(n, 2)}\tzsh\t/tmp/work"
      end

    Application.put_env(:minions, :tmux_command, fn
      "tmux", ["-S", "/tmp/test-default", "list-panes" | _], _ ->
        {Enum.join(panes, "\n"), 0}

      "tmux", ["-S", "/tmp/test-minions", "list-panes" | _], _ ->
        {"error connecting: Permission denied", 1}
    end)

    params = %{
      "status" => "Stopped",
      "sort" => [%{"key" => "session", "descending" => true}]
    }

    assert {:ok,
            %{results: first, count: 41, total: 81, snapshot: version, unavailable_servers: [_]}} =
             Actions.run("tmux_table", params, owner)

    assert {:ok, %{results: second, hasMore: false, snapshot: ^version}} =
             Actions.run(
               "tmux_table",
               Map.merge(params, %{"offset" => 25, "snapshot" => version}),
               owner
             )

    assert Enum.map(first ++ second, & &1.name) == Enum.map(81..1//-2, &"session-#{&1}")
  end

  test "live table filters on harnesses and shells", %{owner: owner} do
    alias Minions.Agents.{ActionRun, Runtime, Session, ShellSession}
    alias Minions.Workflow.{Store, Checkout}

    dir = Store.create(Checkout, %{kind: "directory", path: "/tmp/tmux-harnesses"})
    socket = "/tmp/" <> Runtime.socket()
    Application.put_env(:minions, :tmux_socket_paths, [socket])

    names =
      for harness <- ~w(claude codex antigravity), into: %{} do
        name = "agent-#{Ash.UUID.generate()}"

        session =
          Store.create(Session, %{checkout_id: dir.id, owner_id: owner.id, tmux_name: name})

        Store.create(ActionRun, %{
          session_id: session.id,
          skill: "plain",
          agent: harness,
          status: "running",
          model: "test",
          effort: "medium",
          inputs: %{}
        })

        {harness, name}
      end

    shell = "shell-#{Ash.UUID.generate()}"

    Store.create(ShellSession, %{
      checkout_id: dir.id,
      owner_id: owner.id,
      name: "Shell",
      tmux_name: shell
    })

    all = ["not-from-minions", shell | Map.values(names)]

    panes =
      for {name, n} <- Enum.with_index(all),
          do: "$#{n}\t#{name}\t123\t0\t1700000000\t0\tzsh\t/tmp/tmux-harnesses"

    Application.put_env(:minions, :tmux_command, fn "tmux",
                                                    ["-S", ^socket, "list-panes" | _],
                                                    _ ->
      {Enum.join(panes, "\n"), 0}
    end)

    shown = fn harness ->
      assert {:ok, %{results: rows}} =
               Actions.run("tmux_table", %{"harness" => harness}, owner)

      rows |> Enum.map(& &1.name) |> Enum.sort()
    end

    assert shown.("codex") == [names["codex"]]
    assert shown.("claude,codex") == Enum.sort([names["claude"], names["codex"]])
    assert shown.("shell") == [shell]
    assert shown.("codex,shell") == Enum.sort([names["codex"], shell])
    assert shown.("") == Enum.sort(all)
  end

  test "discovers all users' socket checkouts instead of filtering by the current uid" do
    root = Path.join(System.tmp_dir!(), "tmux-discovery-#{Ash.UUID.generate()}")

    for uid <- [1001, 1002] do
      File.mkdir_p!(Path.join(root, "tmux-#{uid}"))
      File.write!(Path.join([root, "tmux-#{uid}", "default"]), "test socket")
    end

    on_exit(fn -> File.rm_rf!(root) end)
    Application.delete_env(:minions, :tmux_socket_paths)
    Application.put_env(:minions, :tmux_socket_roots, [root])

    Application.put_env(:minions, :tmux_command, fn
      "id", ["-nu", _], _ ->
        {"socket-owner", 0}

      "tmux", ["-S", socket, "list-panes" | _], _ ->
        if String.starts_with?(socket, root),
          do: {"$0\twork\t123\t0\t1700000000\t0\tzsh\t/tmp/work", 0},
          else: {"", 1}
    end)

    %{sessions: sessions, unavailable_servers: []} = TmuxSessions.list()
    assert length(sessions) == 2
    assert Enum.any?(sessions, &String.contains?(&1.socket, "tmux-1001"))
    assert Enum.any?(sessions, &String.contains?(&1.socket, "tmux-1002"))
    assert Enum.all?(sessions, &(&1.os_user == "socket-owner"))
  end

  test "protected servers are reported rather than silently omitted" do
    Application.put_env(:minions, :tmux_command, fn "tmux", args, _ ->
      case args do
        ["-S", "/tmp/test-default", "list-panes" | _] ->
          {"$0\twork\t123\t0\t1700000000\t0\tzsh\t/tmp/work", 0}

        ["-S", "/tmp/test-minions", "list-panes" | _] ->
          {"error connecting: Permission denied", 1}
      end
    end)

    %{sessions: [session], unavailable_servers: [blocked]} = TmuxSessions.list()
    assert session.name == "work"
    assert blocked.socket == "/tmp/test-minions"
    assert blocked.error =~ "Administrator access"
  end

  test "a missing tmux server closes stale records as interrupted, not stopped", %{owner: owner} do
    alias Minions.Agents.{ActionRun, Session}
    alias Minions.Workflow.{Store, Checkout}

    dir = Store.create(Checkout, %{kind: "directory", path: "/tmp/tmux-cleanup"})

    session =
      Store.create(Session, %{
        checkout_id: dir.id,
        owner_id: owner.id,
        tmux_name: "agent-#{Ash.UUID.generate()}"
      })

    run =
      Store.create(ActionRun, %{
        session_id: session.id,
        skill: "plain",
        agent: "codex",
        status: "running",
        model: "test",
        effort: "medium",
        inputs: %{}
      })

    Minions.Repo.query!(
      "UPDATE agent_sessions SET inserted_at = now() - interval '2 minutes' WHERE id = $1",
      [Ecto.UUID.dump!(session.id)]
    )

    Application.put_env(:minions, :tmux_command, fn "tmux",
                                                    ["-L", socket, "list-sessions" | _],
                                                    _ ->
      {"no server running on #{socket}", 1}
    end)

    assert %{closed: 1} = TmuxSessions.close_stale()
    assert Store.get(Session, session.id).closed_at
    assert Store.get(ActionRun, run.id).status == "interrupted"
  end

  test "stop targets the signed session, while forged and replaced sessions are rejected", %{
    owner: owner
  } do
    test_pid = self()

    Application.put_env(:minions, :tmux_command, fn "tmux", args, _ ->
      case args do
        ["-S", "/tmp/test-default", "list-panes" | _] ->
          {"$0\twork\t123\t0\t1700000000\t0\tzsh\t/tmp/work", 0}

        ["-S", "/tmp/test-minions", "list-panes" | _] ->
          {"", 1}

        ["-S", socket, "kill-session", "-t", id] ->
          send(test_pid, {:stopped, socket, id})
          {"", 0}
      end
    end)

    [session] = TmuxSessions.list().sessions

    assert {:error, %{code: "invalid_session"}} =
             Actions.run("stop_tmux_session", %{"token" => "forged"}, owner)

    refute_received {:stopped, _, _}

    assert {:ok, %{stopped: true}} =
             Actions.run("stop_tmux_session", %{"token" => session.token}, owner)

    assert_received {:stopped, "/tmp/test-default", "$0"}

    stale =
      Phoenix.Token.sign(
        MinionsWeb.Endpoint,
        "tmux-stop",
        {"/tmp/test-default", "$0", "old-created-time"}
      )

    assert {:error, %{code: "invalid_session"}} =
             Actions.run("stop_tmux_session", %{"token" => stale}, owner)

    refute_received {:stopped, _, _}
    assert {:error, %{code: "unauthorized"}} = Actions.run("list_tmux_sessions", %{}, nil)
  end
end
