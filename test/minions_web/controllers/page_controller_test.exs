defmodule MinionsWeb.PageControllerTest do
  use MinionsWeb.ConnCase, async: false

  test "dashboard requires a signed-in user", %{conn: conn} do
    assert conn |> get(~p"/") |> redirected_to() == "/sign-in"
  end

  test "a page path signs in first and then returns to that page", %{conn: conn} do
    conn = get(conn, "/settings/checkouts")
    assert redirected_to(conn) == "/sign-in"
    assert get_session(conn, :return_to) == "/settings/checkouts"
  end

  test "a background request does not replace the page to return to", %{conn: conn} do
    conn = get(conn, "/settings/checkouts")

    conn = conn |> recycle() |> get("/session/csrf")
    assert redirected_to(conn) == "/sign-in"
    assert get_session(conn, :return_to) == "/settings/checkouts"

    conn =
      conn
      |> recycle()
      |> put_req_header("sec-fetch-dest", "image")
      |> get("/documents/images/1")

    assert redirected_to(conn) == "/sign-in"
    assert get_session(conn, :return_to) == "/settings/checkouts"
  end

  test "a browser navigation is remembered", %{conn: conn} do
    conn = conn |> put_req_header("sec-fetch-dest", "document") |> get("/plans")
    assert get_session(conn, :return_to) == "/plans"
  end

  test "every app page path is served by the app" do
    pid = Ecto.Adapters.SQL.Sandbox.start_owner!(Minions.Repo, shared: true)
    on_exit(fn -> Ecto.Adapters.SQL.Sandbox.stop_owner(pid) end)

    user = Ash.Seed.seed!(Minions.Accounts.User, %{email: "pages@example.test"})
    {:ok, token, _claims} = AshAuthentication.Jwt.token_for_user(user)
    user = Ash.Resource.put_metadata(user, :token, token)

    for path <-
          ~w(/documents /workspace/tickets/REV-1 /tickets/search /checkouts/removed /directories/d1
             /pull-requests /sessions /settings/git /guide) do
      conn =
        build_conn()
        |> init_test_session(%{})
        |> AshAuthentication.Plug.Helpers.store_in_session(user)
        |> get(path)

      assert html_response(conn, 200) =~ ~s(id="app"), path
    end
  end

  test "unauthenticated RPC is rejected", %{conn: conn} do
    conn = post(conn, "/rpc/run", %{action: "user_session"})
    assert conn.status == 401
  end
end
