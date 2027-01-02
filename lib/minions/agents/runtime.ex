defmodule Minions.Agents.Runtime do
  @moduledoc "Persistent tmux process lifecycle. No shell interpolation of action inputs."
  alias Minions.LocalGit.Command
  import Minions.Workflow.Store, only: [fail: 2]

  def socket, do: Application.get_env(:minions, :tmux_socket) || default_socket()

  @doc """
  The tmux server name from MINIONS_TMUX_SOCKET, or nil when it is unset or empty. The
  name also becomes a directory under ~/.local/state, so it must be one path segment.
  """
  def configured_socket(value) when value in [nil, ""], do: nil

  def configured_socket(value) when value not in [".", ".."] do
    if Regex.match?(~r/\A[A-Za-z0-9._-]+\z/, value), do: value, else: invalid_socket!()
  end

  def configured_socket(_), do: invalid_socket!()

  defp invalid_socket!,
    do:
      raise(
        ArgumentError,
        "MINIONS_TMUX_SOCKET may contain only letters, digits, '.', '_' and '-'"
      )

  defp default_socket,
    do:
      "minions-" <>
        String.slice(:crypto.hash(:sha256, File.cwd!()) |> Base.encode16(case: :lower), 0, 12)

  @exit_status ~S|exited#{?pane_dead_signal, (signal #{pane_dead_signal}), (status #{pane_dead_status})}. This does not establish that the workflow completed.|

  def executable!(name),
    do:
      System.find_executable(name) ||
        fail("missing_tool", "Install #{name} and restart the application.")

  @doc "The command a harness runs, from its row or a test override."
  def agent_executable(key),
    do: Minions.Agents.Harnesses.executable(Minions.Agents.Harnesses.get!(key))

  def start_shell(session, cwd, history_limit, env \\ []) do
    shell = System.get_env("SHELL") || "/bin/sh"
    executable!(shell)

    new_session(session.tmux_name, cwd, [shell, "-i"], [], history_limit, env, fn ->
      fail("terminal_start_failed", "tmux could not start the terminal.")
    end)
  end

  # hook_args are the agent's notification hook options, or [] when they are off.
  def start(session, run, cwd, history_limit, env \\ [], hook_args \\ []) do
    argv = start_gate(session.tmux_name) ++ agent_argv(run, cwd, hook_args)

    # The dead pane keeps the agent's exit status readable by exit_code/1.
    window_options =
      for {option, value} <- [
            {"remain-on-exit", "on"},
            {"remain-on-exit-format",
             Minions.Agents.Harnesses.label(run.agent) <> " " <> @exit_status}
          ],
          arg <- ["set-window-option", "-t", session.tmux_name, option, value, ";"],
          do: arg

    new_session(session.tmux_name, cwd, argv, window_options, history_limit, env, fn ->
      fail("agent_start_failed", "tmux could not start the agent terminal.")
    end)
  end

  # Prints the previous run's screen, then becomes the agent.
  @replay_screen ~S'printf "%s\n" "$1"; shift; exec "$@"'

  @doc """
  Runs the agent again in the dead pane of its session. respawn-pane keeps the pane's
  history but clears its screen, where the previous run left its last output, such as
  its usage summary, so the new command prints that screen before the agent starts.
  The window is already sized, so the agent starts without the start gate.
  """
  def respawn(session, run, cwd, env \\ [], hook_args \\ []) do
    tmux = executable!("tmux")

    screen =
      case Command.run(tmux, ["-L", socket(), "capture-pane", "-p", "-e", "-t", session.tmux_name]) do
        {output, 0} -> String.trim_trailing(output)
        _ -> ""
      end

    args =
      ["-L", socket(), "respawn-pane", "-t", session.tmux_name, "-c", cwd] ++
        Enum.flat_map(env, fn {key, value} -> ["-e", "#{key}=#{value}"] end) ++
        Enum.map(
          [executable!("sh"), "-c", @replay_screen, "sh", screen] ++
            agent_argv(run, cwd, hook_args),
          &literal_argument/1
        )

    case Command.run(tmux, args) do
      {_, 0} -> :ok
      _ -> fail("agent_start_failed", "tmux could not restart the agent.")
    end
  end

  @doc """
  Starts a short-lived, ungated session running `argv`, for a check such as reading
  a harness's usage. Its pane stays after the command exits, so the screen shows why.
  """
  def start_probe(name, cwd, argv) do
    window_options = ["set-window-option", "-t", name, "remain-on-exit", "on", ";"]

    new_session(name, cwd, argv, window_options, 0, [], fn ->
      fail("probe_start_failed", "tmux could not start #{List.first(argv)}.")
    end)
  end

  @doc "Types `text` into a session as is, with no key names interpreted."
  def type_text(name, text),
    do: Command.run(executable!("tmux"), ["-L", socket(), "send-keys", "-t", name, "-l", text])

  @doc "Presses a named key, such as Enter or Escape, in a session."
  def press_key(name, key),
    do: Command.run(executable!("tmux"), ["-L", socket(), "send-keys", "-t", name, key])

  # Agents redraw in place, so a resize after their first frame leaves stale copies
  # in tmux history. The agent waits until Terminal has applied the browser's size,
  # or until the timeout if no browser takes control.
  @start_gate ~S"""
  tmux="$1"; socket="$2"; channel="$3"; seconds="$4"; shift 4
  (sleep "$seconds"; "$tmux" -L "$socket" wait-for -S "$channel") >/dev/null 2>&1 &
  "$tmux" -L "$socket" wait-for "$channel"
  # tmux can report the new layout before it resizes the pane's PTY.
  # Wait up to half a second for the size the agent will actually see.
  expected=$("$tmux" -L "$socket" display-message -p -t "$TMUX_PANE" '#{pane_height} #{pane_width}')
  attempts=10
  while [ "$attempts" -gt 0 ] && [ -n "$expected" ] && [ "$(stty size)" != "$expected" ]; do
    sleep 0.05
    attempts=$((attempts - 1))
  done
  exec "$@"
  """

  defp start_gate(name) do
    case Application.get_env(:minions, :agent_start_timeout_ms, 5_000) do
      0 ->
        []

      ms ->
        [executable!("sh"), "-c", @start_gate, "sh", executable!("tmux"), socket()] ++
          [start_channel(name), to_string(ms / 1000)]
    end
  end

  defp start_channel(name), do: "start-" <> name

  @doc "Lets a gated agent start. tmux remembers the signal if the agent is not yet waiting."
  def release_start(name),
    do: Command.run(executable!("tmux"), ["-L", socket(), "wait-for", "-S", start_channel(name)])

  def window_size(name) do
    case Command.run(
           "tmux",
           [
             "-L",
             socket(),
             "display-message",
             "-p",
             "-t",
             name,
             ~S(#{window_width}x#{window_height})
           ],
           timeout: 1000
         ) do
      {output, 0} ->
        case output |> String.trim() |> String.split("x") |> Enum.map(&Integer.parse/1) do
          [{cols, ""}, {rows, ""}] -> {cols, rows}
          _ -> nil
        end

      _ ->
        nil
    end
  end

  @doc "Makes tmux repaint the whole screen for every client attached to a session."
  def redraw_clients(name) do
    with {output, 0} <-
           Command.run(
             "tmux",
             ["-L", socket(), "list-clients", "-t", name, "-F", ~S(#{client_name})],
             timeout: 1000
           ) do
      for client <- String.split(output, "\n", trim: true),
          do: Command.run("tmux", ["-L", socket(), "refresh-client", "-t", client], timeout: 1000)
    end

    :ok
  end

  @doc "The command line that starts a run's agent, from its harness's adapter."
  def agent_argv(run, cwd, hook_args) do
    harness = Minions.Agents.Harnesses.get!(run.agent)
    Minions.Agents.HarnessAdapter.module!(harness.adapter).argv(run, harness, cwd, hook_args)
  end

  def fullscreen?(run), do: Map.get(run, :fullscreen, false) == true
  def fast?(run), do: Map.get(run, :fast, false) == true

  @doc "How a run handles approvals: `:yolo`, which wins over `:auto`, or `:manual`."
  def permission_mode(%{yolo: true}), do: :yolo
  def permission_mode(%{auto: true}), do: :auto
  def permission_mode(_run), do: :manual

  # tmux execs a multi-argument command directly, without a shell. Panes take TERM
  # from default-terminal, which overrides `new-session -e`. Variables any harness's
  # CLI leaves behind, such as CODEX_* and Claude Code's session markers, are removed
  # so a standalone agent discovers its own tools rather than reusing a dashboard
  # assistant's private transport or identity. One tmux server hosts every harness.
  # `env` reaches only this session, e.g. the GH_TOKEN of the gh identity it acts as.
  defp new_session(name, cwd, command, window_options, history_limit, env, on_failure) do
    tmux = executable!("tmux")

    # tmux 3.6 reads the limit when it creates the first pane. Set the
    # default before new-session, then pin it on that session below.
    args =
      ["-L", socket(), "-f", "/dev/null"] ++
        unset_agent_environment(tmux) ++
        ["set-option", "-g", "default-terminal", "xterm-256color", ";"] ++
        ["set-option", "-g", "history-limit", to_string(history_limit), ";"] ++
        ["new-session", "-d", "-s", name, "-x", "120", "-y", "35", "-c", cwd] ++
        Enum.flat_map(env, fn {key, value} -> ["-e", "#{key}=#{value}"] end) ++
        Enum.map(command, &literal_argument/1) ++
        [";"] ++
        ["set-option", "-t", name, "history-limit", to_string(history_limit), ";"] ++
        window_options ++ ["set-option", "-t", name, "status", "off"]

    case Command.run(tmux, args) do
      {_, 0} -> :ok
      _ -> on_failure.()
    end
  end

  # The server keeps the environment of whichever command started it.
  defp unset_agent_environment(tmux) do
    server =
      case Command.run(tmux, ["-L", socket(), "show-environment", "-g"]) do
        {output, 0} -> String.split(output, "\n")
        _ -> []
      end

    (server ++ Map.keys(System.get_env()))
    |> Enum.map(&(&1 |> String.split("=", parts: 2) |> hd() |> String.trim_leading("-")))
    |> Enum.filter(&Minions.Agents.Harnesses.scrubbed_env?/1)
    |> Enum.uniq()
    |> Enum.flat_map(&["set-environment", "-g", "-u", &1, ";"])
  end

  # tmux ends a command at any argument ending in ";" unless it is escaped as "\;".
  defp literal_argument(value) do
    if String.ends_with?(value, ";"),
      do: String.replace_suffix(value, ";", "\\;"),
      else: value
  end

  @doc """
  The names of sessions whose panes printed output in the last `seconds`. tmux bumps a
  window's activity time on pane output; a session's own activity time moves only on
  client input, so it can't be used here. Empty when the server can't be read.
  """
  def recent_output(seconds) do
    case Command.run(
           "tmux",
           ["-L", socket(), "list-windows", "-a", "-F", "\#{session_name}\t\#{window_activity}"],
           timeout: 2000
         ) do
      {output, 0} -> recent_output(output, System.os_time(:second), seconds)
      _ -> MapSet.new()
    end
  end

  @doc false
  def recent_output(output, now, seconds) do
    for line <- String.split(output, "\n", trim: true),
        [name, at] <- [String.split(line, "\t", parts: 2)],
        {at, ""} <- [Integer.parse(at)],
        now - at <= seconds,
        into: MapSet.new(),
        do: name
  end

  @doc """
  Every tmux session's name, mapped to whether all its panes are still running, from one
  tmux call however many sessions there are. Empty when the server can't be read, so a
  missing name isn't proof that its session ended.
  """
  def pane_states do
    format = "\#{session_name}\t\#{pane_dead}"

    case Command.run("tmux", ["-L", socket(), "list-panes", "-a", "-F", format], timeout: 2000) do
      {output, 0} -> pane_states(output)
      _ -> %{}
    end
  end

  @doc false
  def pane_states(output) do
    for line <- String.split(output, "\n", trim: true),
        [name, dead] <- [String.split(line, "\t", parts: 2)],
        reduce: %{} do
      states -> Map.update(states, name, dead == "0", &(&1 and dead == "0"))
    end
  end

  def alive?(name) do
    match?({_, 0}, Command.run("tmux", ["-L", socket(), "has-session", "-t", name]))
  end

  @doc """
  :alive, :gone when the application's tmux server is running without this session, or
  :unreachable when the server is not running, as when minions is started with a different
  MINIONS_TMUX_SOCKET or folder. Only :gone shows that the session has ended.
  """
  def session_state(name) do
    case Command.run("tmux", ["-L", socket(), "has-session", "-t", name]) do
      {_, 0} -> :alive
      {"can't find session" <> _, _} -> :gone
      _ -> :unreachable
    end
  end

  @doc """
  Whether a session started at `started_at` has ended. An unreachable server shows that
  only when the machine has restarted since, or when the caller saw the session running
  (`reached`), since tmux exits with its last session. Otherwise minions may be looking at
  the wrong server, and saying so would close or interrupt sessions that are still running.
  """
  def ended?(name, started_at, reached \\ false) do
    case session_state(name) do
      :alive -> false
      :gone -> true
      :unreachable -> reached or booted_since?(started_at)
    end
  end

  defp booted_since?(started_at) do
    case booted_at() do
      %DateTime{} = booted_at -> DateTime.compare(booted_at, started_at) == :gt
      nil -> false
    end
  end

  @doc "When the machine last started, or nil when it cannot be read."
  def booted_at do
    with :none <- :persistent_term.get({__MODULE__, :booted_at}, :none) do
      booted_at = read_booted_at()
      :persistent_term.put({__MODULE__, :booted_at}, booted_at)
      booted_at
    end
  end

  defp read_booted_at do
    seconds =
      case :os.type() do
        {:unix, :darwin} ->
          with {output, 0} <- Command.run("sysctl", ["-n", "kern.boottime"]),
               [_, sec] <- Regex.run(~r/sec = (\d+)/, output),
               do: String.to_integer(sec),
               else: (_ -> nil)

        _ ->
          with {:ok, stat} <- File.read("/proc/stat"),
               [_, sec] <- Regex.run(~r/^btime (\d+)$/m, stat),
               do: String.to_integer(sec),
               else: (_ -> nil)
      end

    seconds && DateTime.from_unix!(seconds)
  end

  @doc "The exit code of a pane's command once it has ended, or nil. A signal maps to 128 + signal."
  def exit_code(name) do
    format = ~S(#{pane_dead}:#{pane_dead_status}:#{pane_dead_signal})

    case Command.run("tmux", ["-L", socket(), "display-message", "-p", "-t", name, format]) do
      {"1:" <> status, 0} ->
        case String.split(status, ":") do
          [code, ""] -> String.to_integer(code)
          ["", signal] -> 128 + signal_number(signal)
          _ -> nil
        end

      _ ->
        nil
    end
  end

  # macOS tmux names the signal ("int") where Linux tmux prints its number.
  @signal_numbers %{
    "hup" => 1,
    "int" => 2,
    "quit" => 3,
    "ill" => 4,
    "trap" => 5,
    "abrt" => 6,
    "fpe" => 8,
    "kill" => 9,
    "segv" => 11,
    "pipe" => 13,
    "alrm" => 14,
    "term" => 15
  }

  defp signal_number(signal) do
    case Integer.parse(signal) do
      {number, ""} -> number
      _ -> Map.get(@signal_numbers, String.downcase(signal), 0)
    end
  end

  @doc """
  The pane's copy-mode and alternate-screen flags. tmux history belongs to the main
  screen, so it is unrelated to an alternate-screen app such as vi.
  """
  def pane_state(name) do
    case Command.run(
           "tmux",
           [
             "-L",
             socket(),
             "display-message",
             "-p",
             "-t",
             name,
             ~S(#{pane_in_mode}#{alternate_on})
           ],
           timeout: 1000
         ) do
      {<<mode, alternate, _::binary>>, 0} ->
        %{scrolled_back: mode == ?1, alternate: alternate == ?1}

      _ ->
        %{scrolled_back: false, alternate: false}
    end
  end

  def stop(name) do
    case kill_session(["-L", socket()], name) do
      {_, 0} ->
        :ok

      _ ->
        if alive?(name), do: fail("stop_failed", "Unable to stop this tmux session."), else: :ok
    end
  end

  @doc """
  Kills a tmux session and every process started in it. kill-session alone only
  hangs up the panes, so nohup'd, detached, or HUP-ignoring processes kept running.
  """
  def kill_session(server, name, tmux \\ &Command.run("tmux", &1)) do
    pids =
      case tmux.(server ++ ["list-panes", "-s", "-t", name, "-F", ~S(#{pane_pid} #{pane_tty})]) do
        {output, 0} -> output |> pane_list() |> session_processes()
        _ -> []
      end

    result = tmux.(server ++ ["kill-session", "-t", name])
    terminate(pids)
    result
  end

  defp pane_list(output) do
    for line <- String.split(output, "\n", trim: true),
        [pid, "/dev/" <> tty] <- [String.split(line, " ")],
        {pid, ""} <- [Integer.parse(pid)],
        do: {pid, tty}
  end

  # A pane's processes are its shell's descendants plus anything still holding its tty.
  defp session_processes([]), do: []

  defp session_processes(panes) do
    processes =
      case Command.run("ps", ["-A", "-o", "pid=,ppid=,tty="]) do
        {output, 0} ->
          for line <- String.split(output, "\n", trim: true),
              [pid, ppid, tty] <- [String.split(line)],
              {pid, ""} <- [Integer.parse(pid)],
              {ppid, ""} <- [Integer.parse(ppid)],
              do: {pid, ppid, tty}

        _ ->
          []
      end

    ttys = MapSet.new(panes, &elem(&1, 1))

    roots =
      Enum.map(panes, &elem(&1, 0)) ++
        for {pid, _, tty} <- processes, MapSet.member?(ttys, tty), do: pid

    children = Enum.group_by(processes, &elem(&1, 1), &elem(&1, 0))
    own = String.to_integer(System.pid())

    roots
    |> descendants(children, MapSet.new())
    |> Enum.reject(&(&1 <= 1 or &1 == own))
  end

  defp descendants([], _children, seen), do: MapSet.to_list(seen)

  defp descendants([pid | rest], children, seen) do
    if MapSet.member?(seen, pid),
      do: descendants(rest, children, seen),
      else: descendants(Map.get(children, pid, []) ++ rest, children, MapSet.put(seen, pid))
  end

  defp terminate([]), do: :ok

  defp terminate(pids) do
    signal(pids, "TERM")

    case alive_after(pids, 20) do
      [] -> :ok
      survivors -> signal(survivors, "KILL")
    end
  end

  # Errors are expected: processes exit on their own, and other users' are off-limits.
  defp signal(pids, name), do: Command.run("kill", ["-" <> name | Enum.map(pids, &to_string/1)])

  defp alive_after(pids, 0), do: alive(pids)

  defp alive_after(pids, tries) do
    case alive(pids) do
      [] ->
        []

      _ ->
        Process.sleep(100)
        alive_after(pids, tries - 1)
    end
  end

  defp alive(pids) do
    {output, _} = Command.run("ps", ["-o", "pid=", "-p", Enum.join(pids, ",")])

    for line <- String.split(output, "\n", trim: true),
        {pid, ""} <- [Integer.parse(String.trim(line))],
        do: pid
  end

  def attach_command(name), do: "tmux -L #{socket()} attach-session -t #{name}"

  @doc "Where tmux puts the `-L` socket: its default per-user directory."
  def socket_path,
    do: Path.join([System.get_env("TMUX_TMPDIR") || "/tmp", "tmux-#{uid()}", socket()])

  def uid do
    with :none <- :persistent_term.get({__MODULE__, :uid}, :none) do
      {output, 0} = Command.run("id", ["-u"])
      uid = String.trim(output)
      :persistent_term.put({__MODULE__, :uid}, uid)
      uid
    end
  end

  @doc "argv for one browser attachment's tmux client; closing the client leaves tmux alive."
  def attach_argv(name, %{
        application_escape: application_escape,
        escape_time: escape_time,
        scrollbars: scrollbars?
      }) do
    # Freeze the selected range without moving its cursor or history viewport.
    drag_end =
      for table <- ["copy-mode", "copy-mode-vi"],
          arg <-
            ["bind-key", "-T", table, "MouseDragEnd1Pane"] ++
              ["send-keys", "-X", "copy-selection-no-clear", "-P", "\\;"] ++
              ["send-keys", "-X", "stop-selection", ";"],
          do: arg

    # Shift-click moves the far end of the frozen selection to the pointer and
    # keeps the end where the drag began. rectangle-off redraws the selection
    # at the cursor without moving it.
    extend =
      for table <- ["copy-mode", "copy-mode-vi"],
          arg <-
            ["bind-key", "-T", table, "S-MouseDown1Pane", "select-pane", "\\;"] ++
              ["send-keys", "-X", "other-end", "\\;"] ++
              ["send-keys", "-X", "rectangle-off", "\\;"] ++
              ["send-keys", "-X", "copy-selection-no-clear", "-P", "\\;"] ++
              ["send-keys", "-X", "stop-selection", ";"],
          do: arg

    # The second click selects the word at once. tmux delays DoubleClick until
    # a triple click is ruled out, so a quick copy would find nothing selected,
    # and the delayed binding would then reselect the word after the copy.
    no_double_click =
      for table <- ["root", "copy-mode", "copy-mode-vi"],
          arg <- ["unbind-key", "-q", "-T", table, "DoubleClick1Pane", ";"],
          do: arg

    selection =
      for table <- ["root", "copy-mode", "copy-mode-vi"],
          {gesture, command} <- [
            {"SecondClick1Pane", "select-word"},
            {"TripleClick1Pane", "select-line"}
          ],
          # Entering copy mode queues a redraw, and tmux drops the clipboard
          # write to a client with a redraw pending. Deferring the copy to
          # the next loop lets the redraw go first.
          arg <-
            ["bind-key", "-T", table, gesture] ++
              if(table == "root", do: ["copy-mode", "-H", "\\;"], else: []) ++
              ["send-keys", "-X", command, "\\;"] ++
              if(table == "root", do: ["run-shell", "-d", "0", "\\;"], else: []) ++
              ["send-keys", "-X", "copy-selection-no-clear", "-P", "\\;"] ++
              ["send-keys", "-X", "stop-selection", ";"],
          do: arg

    # tmux's default search keys open the prompt inside the pane (-P), and
    # tmux drops every mouse event in a pane while its prompt is open, so
    # text could not be selected mid-search. The same prompts without -P sit
    # on the bottom line and let the mouse through.
    search =
      for {table, key, flags, label, command} <- [
            {"copy-mode", "C-r", ["-i", "-I", ~S(#{pane_search_string})], "(search up)",
             "search-backward-incremental"},
            {"copy-mode", "C-s", ["-i", "-I", ~S(#{pane_search_string})], "(search down)",
             "search-forward-incremental"},
            {"copy-mode-vi", "/", [], "(search down)", "search-forward"},
            {"copy-mode-vi", "?", [], "(search up)", "search-backward"}
          ],
          arg <-
            ["bind-key", "-T", table, key, "command-prompt"] ++
              flags ++
              ["-T", "search", "-p", label, ~s(send-keys -X #{command} -- "%%"), ";"],
          do: arg

    # The browser sends Esc and Enter here while scrolled up, so an open prompt,
    # such as go to line, gets them first. With none open, both return to live
    # output: tmux leaves Enter unbound with emacs keys, and Esc only clears the
    # selection with vi keys.
    leave =
      for table <- ["copy-mode", "copy-mode-vi"],
          key <- ["Escape", "Enter"],
          arg <- ["bind-key", "-T", table, key, "send-keys", "-X", "cancel", ";"],
          do: arg

    scrollbars =
      for {option, value} <- [
            {"pane-scrollbars", if(scrollbars?, do: "on", else: "off")},
            {"pane-scrollbars-position", "right"},
            {"pane-scrollbars-style", "fg=#94a3b8,bg=#1e293b,width=1,pad=0"},
            # tmux draws the copy-mode selection; its default bg=yellow is
            # xterm.js's mustard ANSI yellow.
            {"mode-style", "fg=#e5e7eb,bg=#264f78"}
          ],
          arg <- ["set-option", "-q", "-w", "-t", name, option, value, ";"],
          do: arg

    # Pass OSC 8 hyperlinks through to xterm.js, and wrap each redraw in synchronized
    # output so xterm.js paints whole frames instead of tearing across socket chunks.
    # appesc: the browser sends Esc as ESC O [, so tmux neither waits to tell Esc
    # from a sequence (500ms while a request is pending) nor reads Esc then a key as Meta.
    features = "xterm*:RGB:hyperlinks:sync" <> if(application_escape, do: ":appesc", else: "")
    # A fixed index keeps repeat attaches idempotent; tmux reads features when the
    # client attaches below.
    [executable!("tmux"), "-L", socket()] ++
      ["set-option", "-s", "extended-keys", "always", ";"] ++
      ["set-option", "-s", "extended-keys-format", "csi-u", ";"] ++
      ["set-option", "-s", "set-clipboard", "external", ";"] ++
      ["set-option", "-s", "escape-time", to_string(escape_time), ";"] ++
      ["set-option", "-s", "terminal-features[9]", features, ";"] ++
      drag_end ++
      extend ++
      search ++
      leave ++
      ["set-option", "-t", name, "mouse", "on", ";"] ++
      scrollbars ++ no_double_click ++ selection ++ ["attach-session", "-t", name]
  end

  def stop_selection(name) do
    match?(
      {_, 0},
      Command.run(
        executable!("tmux"),
        ["-L", socket(), "send-keys", "-t", name, "-X", "stop-selection"],
        timeout: 1000
      )
    )
  rescue
    Minions.Workflow.Error -> false
  end

  def clear_selection(name, return_to_live? \\ false) do
    if return_to_live?, do: close_search_prompts(name)

    case Command.run(executable!("tmux"), [
           "-L",
           socket(),
           "send-keys",
           "-t",
           name,
           "-X",
           if(return_to_live?, do: "cancel", else: "clear-selection")
         ]) do
      {_, 0} ->
        :ok

      _ ->
        # Esc may already have left copy mode, which is where cancel was going.
        if return_to_live? and not pane_state(name).scrolled_back,
          do: :ok,
          else: {:error, "Unable to clear terminal selection."}
    end
  end

  # A copy-mode search prompt sits on the client, not the pane, so leaving copy
  # mode would keep it open, holding the cursor and the next keys. Esc closes
  # it; with no prompt open it just leaves copy mode, which the caller does
  # anyway. tmux names no open prompt, so each attached client gets one. In
  # live mode Esc would reach the program, so nothing is sent then.
  defp close_search_prompts(name) do
    tmux = executable!("tmux")

    with %{scrolled_back: true} <- pane_state(name),
         {clients, 0} <-
           Command.run(
             tmux,
             ["-L", socket(), "list-clients", "-t", name, "-F", ~S(#{client_name})],
             timeout: 1000
           ) do
      for client <- String.split(clients, "\n", trim: true),
          do:
            Command.run(tmux, ["-L", socket(), "send-keys", "-c", client, "-K", "Escape"],
              timeout: 1000
            )
    end

    :ok
  end

  def clear_history(name) do
    # Cancel copy mode when present; tmux returns an error if already live.
    clear_selection(name, true)

    case Command.run(executable!("tmux"), ["-L", socket(), "clear-history", "-t", name]) do
      {_, 0} -> :ok
      _ -> {:error, "Unable to clear terminal scrollback."}
    end
  end

  # The pane's visible screen only, for a hover preview.
  def screen(name) do
    case Command.run(executable!("tmux"), ["-L", socket(), "capture-pane", "-p", "-t", name]) do
      {output, 0} -> {:ok, output}
      _ -> {:error, "The terminal preview is unavailable."}
    end
  end

  def history(name, ansi? \\ false) do
    args = [
      "-L",
      socket(),
      "capture-pane",
      "-p",
      "-J",
      "-S",
      "-",
      "-t",
      name
    ]

    case Command.run(executable!("tmux"), args ++ if(ansi?, do: ["-e"], else: [])) do
      {output, 0} -> {:ok, output}
      _ -> {:error, "Terminal history is unavailable."}
    end
  end

  def plain_prompt, do: Minions.Agents.LaunchOptions.guidance()

  @doc ~s(A plain run starts its harness with no skill; its skill is "plain".)
  def plain?(run), do: run.skill == "plain"

  @doc "What a run sends its agent first: its instructions, after any skill command."
  def invocation(run) do
    harness = Minions.Agents.Harnesses.get!(run.agent)
    Minions.Agents.HarnessAdapter.module!(harness.adapter).invocation(run, harness)
  end

  # Shared Settings instructions followed by the run's additional instructions.
  def instructions(run) do
    inputs = Map.new(run.inputs, fn {key, value} -> {to_string(key), value} end)

    Minions.Agents.LaunchOptions.append_prompt(
      plain_prompt(),
      Minions.Agents.LaunchOptions.additional_prompt(inputs)
    )
  end

  @doc """
  The skill command and the arguments its template rendered when the run started.
  A skill with no command sends the rendered template alone, as a prompt.
  """
  def skill_invocation(run), do: skill_invocation(run, Minions.Agents.Harnesses.get!(run.agent))

  def skill_invocation(%{skill: skill, inputs: inputs}, harness) do
    case {skill, Map.get(inputs, "arguments") || Map.get(inputs, :arguments) || ""} do
      {"", arguments} -> arguments
      {skill, ""} -> harness.skill_prefix <> skill
      {skill, arguments} -> harness.skill_prefix <> skill <> " " <> arguments
    end
  end
end
