defmodule MinionsWeb.CsrfTokenControllerTest do
  use MinionsWeb.ConnCase, async: false

  setup do
    pid = Ecto.Adapters.SQL.Sandbox.start_owner!(Minions.Repo, shared: true)
    on_exit(fn -> Ecto.Adapters.SQL.Sandbox.stop_owner(pid) end)

    user = Ash.Seed.seed!(Minions.Accounts.User, %{email: "csrf@example.test"})
    {:ok, token, _claims} = AshAuthentication.Jwt.token_for_user(user)
    user = Ash.Resource.put_metadata(user, :token, token)

    conn =
      build_conn()
      |> init_test_session(%{})
      |> AshAuthentication.Plug.Helpers.store_in_session(user)

    %{conn: conn}
  end

  test "returns the session's current token, which a stale tab can use", ctx do
    conn = get(ctx.conn, "/session/csrf")
    assert %{"token" => token} = json_response(conn, 200)

    conn =
      conn
      |> recycle()
      |> put_req_header("x-csrf-token", token)
      |> post("/session/activity")

    assert response(conn, 204)
  end

  test "does not count as activity", ctx do
    last = System.system_time(:millisecond) - 60_000
    conn = ctx.conn |> put_session("last_active_at", last) |> get("/session/csrf")
    assert get_session(conn, "last_active_at") == last
  end
end
