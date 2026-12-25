defmodule MinionsWeb.AgentAuth do
  @moduledoc "Requires an agent token, as `Authorization: Bearer minions_…`."

  import Plug.Conn

  def init(opts), do: opts

  def call(conn, _opts) do
    with ["Bearer " <> value] <- get_req_header(conn, "authorization"),
         %{} = token <- Minions.Workflow.AgentTokens.verify(String.trim(value)) do
      assign(conn, :agent_token, token)
    else
      _ ->
        conn
        |> put_status(401)
        |> Phoenix.Controller.json(%{
          error: %{
            code: "unauthorized",
            message: "Send a valid agent token. Create one in Settings → Agent access."
          }
        })
        |> halt()
    end
  end
end
