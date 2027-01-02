defmodule Minions.Agents.SkillTokenTest do
  use Minions.DataCase, async: true
  import ExUnit.CaptureLog
  alias Minions.Workflow.{AgentToken, AgentTokens}

  setup do
    %{owner: user("owner@example.test"), other: user("other@example.test")}
  end

  defp user(email), do: Ash.Seed.seed!(Minions.Accounts.User, %{email: email})

  defp set(id, column, value) do
    Minions.Repo.query!("UPDATE agent_tokens SET #{column} = $1 WHERE id = $2", [
      value,
      Ecto.UUID.dump!(id)
    ])
  end

  defp assert_none(user) do
    assert AgentTokens.warning(user) =~ "Settings → API Keys"
    assert AgentTokens.session_env(user) == []
  end

  test "warns when the user has no token", %{owner: owner} do
    assert_none(owner)
  end

  test "passes only the user's own token without counting it as used", %{
    owner: owner,
    other: other
  } do
    %{id: id, token: value} = AgentTokens.create(owner, "Coordinator")

    assert AgentTokens.warning(owner) == nil
    assert AgentTokens.session_env(owner) == [{"MINIONS_TOKEN", value}]
    assert_none(other)
    assert Ash.get!(AgentToken, id, authorize?: false).last_used_at == nil
  end

  test "keeps the value encrypted and out of the list", %{owner: owner} do
    %{token: value} = AgentTokens.create(owner, "Coordinator")

    %{rows: [[encrypted]]} = Minions.Repo.query!("SELECT encrypted_value FROM agent_tokens")
    refute encrypted =~ value
    refute Base.decode64!(encrypted) =~ value

    %{tokens: [listed]} = AgentTokens.list(owner)
    refute inspect(listed) =~ value
    refute Map.has_key?(listed, :value)
  end

  test "uses the newest token that is still good", %{owner: owner} do
    %{id: old_id, token: old} = AgentTokens.create(owner, "Old")
    set(old_id, "inserted_at", ~U[2026-01-01 00:00:00.000000Z])
    %{id: new_id, token: new} = AgentTokens.create(owner, "New")
    assert AgentTokens.session_env(owner) == [{"MINIONS_TOKEN", new}]

    AgentTokens.revoke(owner, new_id)
    assert AgentTokens.session_env(owner) == [{"MINIONS_TOKEN", old}]

    set(old_id, "expires_at", ~U[2026-01-02 00:00:00.000000Z])
    assert_none(owner)
  end

  test "uses the chosen token while it works, else the newest", %{owner: owner, other: other} do
    %{id: old_id, token: old} = AgentTokens.create(owner, "Old")
    set(old_id, "inserted_at", ~U[2026-01-01 00:00:00.000000Z])
    %{id: new_id, token: new} = AgentTokens.create(owner, "New")
    %{id: foreign_id} = AgentTokens.create(other, "Theirs")

    assert [%{id: ^new_id, name: "New"}, %{id: ^old_id, name: "Old"}] = AgentTokens.usable(owner)
    assert AgentTokens.session_env(owner, old_id) == [{"MINIONS_TOKEN", old}]
    assert AgentTokens.session_env(owner, foreign_id) == [{"MINIONS_TOKEN", new}]

    AgentTokens.revoke(owner, old_id)
    assert AgentTokens.session_env(owner, old_id) == [{"MINIONS_TOKEN", new}]
  end

  test "skips a token from before values were kept", %{owner: owner} do
    %{id: id, token: value} = AgentTokens.create(owner, "Coordinator")
    set(id, "encrypted_value", nil)

    assert_none(owner)
    assert AgentTokens.verify(value)
  end

  test "warns instead of failing when the vault key was lost", %{owner: owner} do
    %{id: id} = AgentTokens.create(owner, "Coordinator")

    {:ok, encrypted} =
      Cloak.Ciphers.AES.GCM.encrypt(:erlang.term_to_binary("minions_lost"),
        tag: "AES.GCM.V1",
        key: :crypto.strong_rand_bytes(32),
        iv_length: 12
      )

    set(id, "encrypted_value", Base.encode64(encrypted))

    assert capture_log(fn -> assert_none(owner) end) =~ "can't be decrypted"
  end
end
