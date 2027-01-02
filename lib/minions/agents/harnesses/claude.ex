defmodule Minions.Agents.Harnesses.Claude do
  @moduledoc "Claude Code: the prompt is its last argument, and hooks come from a settings file."
  @behaviour Minions.Agents.HarnessAdapter
  alias Minions.Agents.{Notifications, Runtime}

  # Claude Code's own session markers; a standalone agent must not reuse them.
  @session_variables ~w(CLAUDECODE CLAUDE_CODE_ENTRYPOINT CLAUDE_CODE_SSE_PORT)
  @question_matcher "^AskUserQuestion$"

  def question_matcher, do: @question_matcher

  # Inline, Claude stays off the alternate screen so its output lands in tmux history
  # for scrollback. In fullscreen mode it owns the screen and the mouse, so clicks
  # reach its menus.
  @impl true
  def argv(run, harness, _cwd, hook_args) do
    if(Runtime.fullscreen?(run),
      do: [],
      else: [Runtime.executable!("env"), "CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1"]
    ) ++
      [Runtime.executable!(Runtime.agent_executable(harness.key))] ++
      ["--model", run.model, "--effort", run.effort] ++
      permission_args(Runtime.permission_mode(run)) ++
      settings_args(Runtime.fast?(run), hook_args) ++
      case Map.get(run, :inputs, %{})["resume_conversation_id"] do
        nil -> prompt_args(run, harness)
        id -> ["--resume", id]
      end
  end

  # Auto mode still asks about risky actions. Naming the mode keeps a saved
  # default from choosing another one.
  defp permission_args(:yolo), do: ["--dangerously-skip-permissions"]
  defp permission_args(:auto), do: ["--permission-mode", "auto"]
  defp permission_args(:manual), do: ["--permission-mode", "manual"]

  # Claude reads one --settings value, so fast mode joins the hooks' settings file
  # rather than adding a second flag. fastMode leaves a model without fast mode as is.
  defp settings_args(fast, ["--settings", path | rest]) do
    settings = path |> File.read!() |> Jason.decode!() |> Map.put("fastMode", fast)
    ["--settings", Jason.encode!(settings) | rest]
  end

  defp settings_args(fast, hook_args),
    do: ["--settings", Jason.encode!(%{"fastMode" => fast}) | hook_args]

  # A Claude slash command takes the rest of its line as the skill's arguments, so
  # the instructions go into the system prompt instead.
  defp prompt_args(run, harness) do
    case {Runtime.plain?(run), Runtime.instructions(run)} do
      {true, ""} -> []
      {true, text} -> [text]
      {false, ""} -> [Runtime.skill_invocation(run, harness)]
      {false, text} -> ["--append-system-prompt", text, Runtime.skill_invocation(run, harness)]
    end
  end

  @impl true
  def prompt_delivery, do: :argv

  @impl true
  def invocation(run, harness) do
    if Runtime.plain?(run),
      do: Runtime.instructions(run),
      else: Runtime.skill_invocation(run, harness)
  end

  @impl true
  def scrubbed_env?(name), do: name in @session_variables

  @impl true
  def capabilities,
    do: %{inline: true, skills: true, pr_assessment: true, inbox: true, fast: true}

  @impl true
  def notification_provider, do: "claude_code"

  # --settings adds to the user's and project's settings; it replaces none of their hooks.
  @impl true
  def hook_launch(_hooks),
    do: %{args: ["--settings", Notifications.claude_settings_path()], env: []}

  # Print mode from the scratch directory, which holds the evidence, with only the
  # Read tool unless YOLO. Its JSON result carries the report as structured_output.
  @impl true
  def review_check(check) do
    args =
      [
        "--model",
        check.model,
        "--effort",
        check.effort,
        "--output-format",
        "json",
        "--json-schema",
        File.read!(check.schema),
        "--no-session-persistence",
        "--strict-mcp-config",
        "--settings",
        Jason.encode!(%{"fastMode" => false})
      ] ++
        if(check.yolo,
          do: ["--dangerously-skip-permissions"],
          else: ["--permission-mode", "manual", "--tools", "Read", "--allowedTools", "Read"]
        ) ++ ["-p"]

    message = fn output ->
      case Jason.decode(output) do
        {:ok, %{"structured_output" => report}} when is_map(report) -> Jason.encode!(report)
        {:ok, %{"result" => result}} when is_binary(result) -> result
        _ -> output
      end
    end

    {:ok, %{args: args, opts: [cd: check.scratch, stderr_to_stdout: false], message: message}}
  end
end
