defmodule Minions.Workflow.AgentTokens do
  @moduledoc "Creates, lists, revokes and checks `Minions.Workflow.AgentToken`s."

  require Ash.Query
  import Minions.Workflow.Store, only: [fail: 2, now: 0]
  alias Minions.Workflow.AgentToken

  @prefix "minions_"
  @days 90

  @doc "Creates a token for the user. The result is the only place its value appears."
  def create(user, name) do
    value = @prefix <> Base.url_encode64(:crypto.strong_rand_bytes(32), padding: false)

    token =
      Ash.create!(
        AgentToken,
        %{
          user_id: user.id,
          name: name,
          hash: hash(value),
          expires_at: DateTime.add(now(), @days, :day)
        },
        authorize?: false
      )

    Map.put(summary(token), :token, value)
  end

  def list(user) do
    tokens = AgentToken |> Ash.Query.sort(inserted_at: :desc) |> Ash.read!(actor: user)
    %{tokens: Enum.map(tokens, &summary/1)}
  end

  @doc "Revokes one of the user's tokens, which also releases what it claimed."
  def revoke(user, id) do
    case AgentToken |> Ash.Query.filter(id == ^id) |> Ash.read_one!(actor: user) do
      nil -> fail("not_found", "This token no longer exists.")
      token -> Ash.destroy!(token, authorize?: false)
    end

    %{}
  end

  @doc "The unexpired token with this value and its user, or nil."
  def verify(@prefix <> _ = value) do
    AgentToken
    |> Ash.Query.filter(hash == ^hash(value) and expires_at > ^now())
    |> Ash.Query.load(:user)
    |> Ash.read_one!(authorize?: false)
    |> touch()
  end

  def verify(_value), do: nil

  defp touch(nil), do: nil

  defp touch(token) do
    Ash.update!(token, %{last_used_at: now()}, action: :touch, authorize?: false)
    token
  end

  # The value is random, so a plain hash is enough.
  defp hash(value), do: :crypto.hash(:sha256, value)

  defp summary(token), do: Map.take(token, [:id, :name, :expires_at, :last_used_at, :inserted_at])
end
