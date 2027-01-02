defmodule MinionsWeb.RequireUser do
  import Plug.Conn
  def init(opts), do: opts

  def call(conn, _opts) do
    if conn.assigns[:current_user] do
      Minions.Activity.touch()
      conn
    else
      if String.starts_with?(conn.request_path, "/rpc/") do
        conn
        |> put_resp_content_type("application/json")
        |> send_resp(401, "{\"error\":\"Sign in to continue\"}")
        |> halt()
      else
        conn
        |> remember_page()
        |> Phoenix.Controller.redirect(to: "/sign-in")
        |> halt()
      end
    end
  end

  # Signing in returns to the page that was asked for. An open tab's background requests
  # (the CSRF token refresh, images) are not pages, so they must not replace it.
  defp remember_page(%{method: "GET", path_info: ["session" | _]} = conn), do: conn

  defp remember_page(%{method: "GET"} = conn) do
    if get_req_header(conn, "sec-fetch-dest") in [[], ["document"]],
      do: put_session(conn, :return_to, Phoenix.Controller.current_path(conn, %{})),
      else: conn
  end

  defp remember_page(conn), do: conn
end
