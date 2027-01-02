defmodule Minions.TmuxSettingsTest do
  use Minions.DataCase, async: false

  alias Minions.Agents.Runtime
  alias Minions.Workflow.TmuxSettings

  test "settings default to the unambiguous Esc key and saves replace the singleton" do
    assert TmuxSettings.current() == %{
             application_escape: true,
             escape_time: 10,
             history_limit: 20_000,
             scrollbars: true
           }

    values = %{application_escape: false, escape_time: 50, history_limit: 0, scrollbars: false}
    assert {:ok, ^values} = TmuxSettings.save(values)
    assert TmuxSettings.current() == values
    assert [_] = Ash.read!(TmuxSettings)
  end

  test "invalid values are rejected without replacing saved values" do
    saved = TmuxSettings.current()

    for {field, invalid} <- [
          escape_time: -1,
          escape_time: 2001,
          escape_time: nil,
          history_limit: -1,
          history_limit: 1_000_001,
          history_limit: nil,
          scrollbars: nil
        ],
        do: assert({:error, _} = TmuxSettings.save(%{saved | field => invalid}))

    assert TmuxSettings.current() == saved
  end

  test "attach argv applies escape time and toggles appesc and scrollbars" do
    on = %{TmuxSettings.defaults() | escape_time: 25}
    argv = Runtime.attach_argv("session", on)
    assert slice?(argv, ["set-option", "-s", "escape-time", "25"])
    assert slice?(argv, ["terminal-features[9]", "xterm*:RGB:hyperlinks:sync:appesc"])
    assert slice?(argv, ["session", "pane-scrollbars", "on"])

    for table <- ["copy-mode", "copy-mode-vi"],
        do:
          assert(
            slice?(argv, [
              "bind-key",
              "-T",
              table,
              "S-MouseDown1Pane",
              "select-pane",
              "\\;",
              "send-keys",
              "-X",
              "other-end",
              "\\;",
              "send-keys",
              "-X",
              "rectangle-off"
            ])
          )

    for table <- ["root", "copy-mode", "copy-mode-vi"] do
      assert slice?(argv, ["unbind-key", "-q", "-T", table, "DoubleClick1Pane"])
      assert slice?(argv, ["bind-key", "-T", table, "SecondClick1Pane"])
    end

    assert slice?(argv, [
             "send-keys",
             "-X",
             "select-word",
             "\\;",
             "run-shell",
             "-d",
             "0",
             "\\;",
             "send-keys",
             "-X",
             "copy-selection-no-clear"
           ])

    # Search prompts stay out of the pane (no -P) so the mouse still selects.
    assert slice?(argv, [
             "bind-key",
             "-T",
             "copy-mode",
             "C-r",
             "command-prompt",
             "-i",
             "-I",
             "\#{pane_search_string}",
             "-T",
             "search",
             "-p",
             "(search up)",
             ~s(send-keys -X search-backward-incremental -- "%%")
           ])

    for {table, key} <- [{"copy-mode", "C-s"}, {"copy-mode-vi", "/"}, {"copy-mode-vi", "?"}],
        do: assert(slice?(argv, ["bind-key", "-T", table, key, "command-prompt"]))

    # Esc and Enter leave copy mode with both key sets when no prompt takes them.
    for table <- ["copy-mode", "copy-mode-vi"],
        key <- ["Escape", "Enter"],
        do: assert(slice?(argv, ["bind-key", "-T", table, key, "send-keys", "-X", "cancel", ";"]))

    argv = Runtime.attach_argv("session", %{on | application_escape: false, scrollbars: false})
    assert slice?(argv, ["terminal-features[9]", "xterm*:RGB:hyperlinks:sync"])
    assert slice?(argv, ["session", "pane-scrollbars", "off"])
  end

  defp slice?(list, part),
    do: list |> Enum.chunk_every(length(part), 1) |> Enum.member?(part)
end
