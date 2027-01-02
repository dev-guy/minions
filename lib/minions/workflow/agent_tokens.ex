defmodule Minions.Workflow.AgentTokens do
  @moduledoc "Creates, lists, revokes and checks `Minions.Workflow.AgentToken`s."

  require Ash.Query
  require Logger
  import Minions.Workflow.Store, only: [fail: 2, now: 0]
  alias Minions.Workflow.AgentToken

  @prefix "minions_"
  @days 90

  @doc "Creates a token for the user. The result is the only place its value is shown."
  def create(user, name) do
    value = @prefix <> Base.url_encode64(:crypto.strong_rand_bytes(32), padding: false)

    token =
      Ash.create!(
        AgentToken,
        %{
          user_id: user.id,
          name: name,
          hash: hash(value),
          value: value,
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

  @doc "The user's tokens that a skill can be given, newest first."
  def usable(user), do: user |> usable_tokens() |> Enum.map(&summary/1)

  @doc """
  The variable that gives one of the user's sessions a token, if they have any: the
  chosen one, or the newest when none was chosen or it has stopped working since.
  """
  def session_env(user, chosen_id \\ nil) do
    tokens = usable_tokens(user)
    chosen = Enum.find(tokens, List.first(tokens), &(&1.id == chosen_id))

    case decrypt(chosen, user) do
      nil -> []
      value -> [{"MINIONS_TOKEN", value}]
    end
  end

  @doc "Why the user's sessions would get no token, or nil when they would get one."
  def warning(user) do
    if session_env(user) == [] do
      "This skill needs an agent access token, but you have none it can use. Create one " <>
        "in Settings → API Keys. You can still start the skill, but it can't use the API."
    end
  end

  # Doesn't count as a use of the tokens.
  defp usable_tokens(user) do
    AgentToken
    |> Ash.Query.filter(expires_at > ^now() and not is_nil(encrypted_value))
    |> Ash.Query.sort(inserted_at: :desc)
    |> Ash.read!(actor: user)
  end

  defp decrypt(nil, _user), do: nil

  # A token saved under a lost vault key can't be read. Creating another fixes it.
  # Ash raises for that instead of returning an error.
  defp decrypt(token, user) do
    Ash.load!(token, :value, actor: user).value
  rescue
    _ in Ash.Error.Unknown ->
      Logger.warning("Agent token #{token.id} can't be decrypted with the current vault key")
      nil
  end

  defp touch(nil), do: nil

  defp touch(token) do
    Ash.update!(token, %{last_used_at: now()}, action: :touch, authorize?: false)
    token
  end

  # The value is random, so a plain hash is enough to look it up by.
  defp hash(value), do: :crypto.hash(:sha256, value)

  defp summary(token), do: Map.take(token, [:id, :name, :expires_at, :last_used_at, :inserted_at])
end
