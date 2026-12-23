defmodule Minions.Workflow.ModelsTest do
  use Minions.DataCase, async: false
  alias Minions.Agents.Harnesses
  alias Minions.Workflow.{Actions, Model, Store}

  setup do
    Harnesses.invalidate()
    on_exit(&Harnesses.invalidate/0)
  end

  defp harnesses_of(name) do
    for model <- Ash.read!(Model, load: [:harness]),
        model.name == name,
        do: model.harness.key
  end

  defp harness_id(key), do: Harnesses.get!(key).id

  test "the migration keeps each harness's defaults under it" do
    assert "codex" in harnesses_of("gpt-6.1-sol")
    assert "claude" in harnesses_of("claude-opus-5-5")
  end

  test "configuring a profile remembers its model under that profile's harness" do
    Minions.SampleSkills.import!([
      Minions.SampleSkills.bot_review(),
      Minions.SampleSkills.implement()
    ])

    assert {:ok, _} =
             Actions.run(:configure_review_agent, %{
               harness: "codex",
               profile: "bot_review",
               model: "gpt-new",
               effort: "high"
             })

    assert {:ok, _} =
             Actions.run(:configure_review_agent, %{
               harness: "claude",
               profile: "implement",
               model: "claude-new",
               effort: "high"
             })

    assert harnesses_of("gpt-new") == ["codex"]
    assert harnesses_of("claude-new") == ["claude"]

    # Saving again doesn't duplicate it.
    assert {:ok, _} =
             Actions.run(:configure_review_agent, %{
               harness: "codex",
               profile: "review_check",
               model: "gpt-new",
               effort: "low"
             })

    assert harnesses_of("gpt-new") == ["codex"]
  end

  test "an invalid model is not remembered" do
    assert {:error, _} =
             Actions.run(:configure_review_agent, %{
               harness: "codex",
               profile: "review_check",
               model: "bad model",
               effort: "low"
             })

    refute Store.find(Model, name: "bad model")
  end

  test "a name is unique within a harness, and can be listed under two" do
    assert {:ok, model} =
             Ash.create(Model, %{name: " shared-x ", harness_id: harness_id("claude")})

    assert model.name == "shared-x"
    assert {:error, _} = Ash.create(Model, %{name: "shared-x", harness_id: harness_id("claude")})

    assert {:ok, _} =
             Ash.create(Model, %{name: "shared-x", harness_id: harness_id("antigravity")})

    assert Enum.sort(harnesses_of("shared-x")) == ["antigravity", "claude"]
    assert :ok = Ash.destroy(model)
    assert harnesses_of("shared-x") == ["antigravity"]
  end

  test "adding a model needs a harness" do
    assert {:error, _} = Ash.create(Model, %{name: "orphan"})
  end

  defp names_in_order(key) do
    harness = Ash.load!(Harnesses.get!(key), [:models], reuse_values?: false)
    Enum.map(harness.models, & &1.name)
  end

  defp model_ids(key) do
    harness = Ash.load!(Harnesses.get!(key), [:models], reuse_values?: false)
    Enum.map(harness.models, & &1.id)
  end

  test "a new model goes last in its harness's list" do
    before = names_in_order("claude")

    assert {:ok, _} =
             Ash.create(Model, %{name: "aaa-first-by-name", harness_id: harness_id("claude")})

    assert names_in_order("claude") == before ++ ["aaa-first-by-name"]
  end

  test "reordering a harness's models sets the order they are offered in" do
    {:ok, _} = Ash.create(Model, %{name: "order-a", harness_id: harness_id("claude")})
    {:ok, _} = Ash.create(Model, %{name: "order-b", harness_id: harness_id("claude")})
    reversed = Enum.reverse(model_ids("claude"))

    assert :ok =
             Model
             |> Ash.ActionInput.for_action(:reorder, %{
               harness_id: harness_id("claude"),
               model_ids: reversed
             })
             |> Ash.run_action()

    assert model_ids("claude") == reversed

    assert Enum.map(Ash.read!(Model, action: :list), & &1.id)
           |> Enum.filter(&(&1 in reversed)) == reversed
  end

  test "a reorder that doesn't name exactly the harness's models is refused" do
    ids = model_ids("claude")

    for wrong <- [tl(ids), ids ++ [hd(model_ids("codex"))], [hd(ids) | tl(ids)] ++ [hd(ids)]] do
      assert {:error, _} =
               Model
               |> Ash.ActionInput.for_action(:reorder, %{
                 harness_id: harness_id("claude"),
                 model_ids: wrong
               })
               |> Ash.run_action()
    end

    assert model_ids("claude") == ids
  end
end
