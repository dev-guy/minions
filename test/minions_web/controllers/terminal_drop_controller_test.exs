defmodule MinionsWeb.TerminalDropControllerTest do
  use MinionsWeb.ConnCase, async: false

  setup do
    pid = Ecto.Adapters.SQL.Sandbox.start_owner!(Minions.Repo, shared: true)
    on_exit(fn -> Ecto.Adapters.SQL.Sandbox.stop_owner(pid) end)

    user = Ash.Seed.seed!(Minions.Accounts.User, %{email: "drops@example.test"})
    {:ok, token, _claims} = AshAuthentication.Jwt.token_for_user(user)
    user = Ash.Resource.put_metadata(user, :token, token)

    conn =
      build_conn()
      |> init_test_session(%{})
      |> AshAuthentication.Plug.Helpers.store_in_session(user)

    %{conn: conn}
  end

  defp upload(data, name) do
    path = Path.join(System.tmp_dir!(), "drop-#{System.unique_integer([:positive])}")
    File.write!(path, data)
    on_exit(fn -> File.rm(path) end)
    %Plug.Upload{path: path, filename: name, content_type: "application/octet-stream"}
  end

  test "a dropped file is copied to a private folder under its own name", ctx do
    conn = post(ctx.conn, "/terminal/drops", %{file: upload("log line", "build log.txt")})
    assert %{"path" => path} = json_response(conn, 200)
    on_exit(fn -> File.rm_rf(Path.dirname(path)) end)

    assert Path.basename(path) == "build log.txt"
    assert File.read!(path) == "log line"
    assert %File.Stat{access: :read_write} = File.stat!(Path.dirname(path))
    assert Bitwise.band(File.stat!(Path.dirname(path)).mode, 0o777) == 0o700
  end

  test "a file name can't leave its folder", ctx do
    first = json_response(post(ctx.conn, "/terminal/drops", %{file: upload("a", "..")}), 200)
    second = json_response(post(ctx.conn, "/terminal/drops", %{file: upload("b", "x\\y")}), 200)
    on_exit(fn -> Enum.each([first, second], &File.rm_rf(Path.dirname(&1["path"]))) end)

    assert Path.basename(first["path"]) == "file"
    assert Path.basename(second["path"]) == "x_y"
    refute Path.dirname(first["path"]) == Path.dirname(second["path"])
  end

  test "a request without a file is refused", ctx do
    assert %{"error" => _} = json_response(post(ctx.conn, "/terminal/drops", %{}), 400)
  end

  test "signed-out requests are refused" do
    conn = post(build_conn(), "/terminal/drops", %{})
    refute conn.status == 200
  end
end
