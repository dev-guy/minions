defmodule Minions.Agents.LaunchOptions do
  @moduledoc "Validated per-run overrides of configured agent defaults."
  import Minions.Workflow.Store, only: [fail: 2]

  # The effort must be one the harness's CLI accepts.
  def resolve(harness, defaults, params) do
    model = Map.get(params, "model", defaults.model)
    effort = Map.get(params, "effort", defaults.effort)
    auto = Map.get(params, "auto", Map.get(defaults, :auto, false))
    yolo = Map.get(params, "yolo", false)
    fullscreen = Map.get(params, "fullscreen", Map.get(defaults, :fullscreen, false))
    fast = Map.get(params, "fast", Map.get(defaults, :fast, false))

    unless is_binary(model) and Regex.match?(~r/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/, model),
      do: fail("invalid_model", "Enter a valid model.")

    unless effort in harness.efforts,
      do: fail("invalid_effort", "Choose a reasoning effort #{harness.label} supports.")

    unless is_boolean(auto), do: fail("invalid_mode", "Auto mode must be true or false.")
    unless is_boolean(yolo), do: fail("invalid_mode", "YOLO mode must be true or false.")

    unless is_boolean(fullscreen),
      do: fail("invalid_mode", "Fullscreen mode must be true or false.")

    unless is_boolean(fast), do: fail("invalid_mode", "Fast mode must be true or false.")

    %{
      model: model,
      effort: effort,
      # Never both: YOLO turns auto mode off.
      auto: auto and not yolo,
      yolo: yolo,
      fullscreen: fullscreen,
      fast: fast
    }
  end

  def guidance do
    case Minions.Workflow.PromptSettings.current() do
      "" -> ""
      prompt -> "Shared instructions (JSON string): " <> Jason.encode!(prompt)
    end
  end

  def additional_prompt(params) do
    case Map.get(params, "additional_prompt", "") do
      text when is_binary(text) ->
        if String.length(text) > 10_000,
          do:
            fail("invalid_prompt", "Additional instructions must be 10,000 characters or fewer.")

        String.trim(text)

      _ ->
        fail("invalid_prompt", "Additional instructions must be text.")
    end
  end

  def append_prompt(prompt, ""), do: prompt

  def append_prompt(prompt, text) do
    # Keep terminal submission on one line; JSON preserves newlines and quotes
    # without interpreting user text as terminal control sequences.
    String.trim_leading(
      prompt <> " Additional instructions (JSON string): " <> Jason.encode!(text)
    )
  end
end
