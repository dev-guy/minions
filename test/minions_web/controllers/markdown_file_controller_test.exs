defmodule MinionsWeb.MarkdownFileControllerTest do
  use MinionsWeb.ConnCase, async: false

  setup do
    pid = Ecto.Adapters.SQL.Sandbox.start_owner!(Minions.Repo, shared: true)
    on_exit(fn -> Ecto.Adapters.SQL.Sandbox.stop_owner(pid) end)

    user = Ash.Seed.seed!(Minions.Accounts.User, %{email: "markdown@example.test"})
    {:ok, token, _claims} = AshAuthentication.Jwt.token_for_user(user)
    user = Ash.Resource.put_metadata(user, :token, token)

    conn =
      build_conn()
      |> init_test_session(%{})
      |> AshAuthentication.Plug.Helpers.store_in_session(user)

    dir = Path.join(System.tmp_dir!(), "markdown-#{System.unique_integer([:positive])}")
    File.mkdir_p!(dir)
    on_exit(fn -> File.rm_rf(dir) end)

    %{conn: conn, dir: dir}
  end

  defp fetch(conn, path), do: get(conn, "/markdown-files", %{path: path})

  test "an existing .md file is read", %{conn: conn, dir: dir} do
    path = Path.join(dir, "notes.md")
    File.write!(path, "# Notes\n")

    assert %{"name" => "notes.md", "path" => ^path, "content" => "# Notes\n"} =
             json_response(fetch(conn, path), 200)
  end

  test "other files, relative paths and missing files are refused", %{conn: conn, dir: dir} do
    secret = Path.join(dir, "secret.txt")
    File.write!(secret, "hidden")

    assert json_response(fetch(conn, secret), 400)["error"] =~ ".md"
    assert json_response(fetch(conn, "notes.md"), 400)
    assert json_response(fetch(conn, Path.join(dir, "missing.md")), 404)
    assert json_response(get(conn, "/markdown-files"), 400)

    File.mkdir_p!(Path.join(dir, "folder.md"))
    assert json_response(fetch(conn, Path.join(dir, "folder.md")), 404)
  end

  test "a symlink is followed only to another .md file", %{conn: conn, dir: dir} do
    secret = Path.join(dir, "secret.txt")
    File.write!(secret, "hidden")
    File.ln_s!(secret, Path.join(dir, "trap.md"))

    assert json_response(fetch(conn, Path.join(dir, "trap.md")), 404)
    refute fetch(conn, Path.join(dir, "trap.md")).resp_body =~ "hidden"

    File.write!(Path.join(dir, "real.md"), "real")
    File.ln_s!("real.md", Path.join(dir, "alias.md"))
    assert json_response(fetch(conn, Path.join(dir, "alias.md")), 200)["content"] == "real"
  end

  test "binary and oversized files are refused", %{conn: conn, dir: dir} do
    binary = Path.join(dir, "binary.md")
    File.write!(binary, <<0xFF, 0xFE, 0x00>>)
    assert json_response(fetch(conn, binary), 422)

    big = Path.join(dir, "big.md")
    File.write!(big, :binary.copy("a", 2 * 1024 * 1024 + 1))
    assert json_response(fetch(conn, big), 413)
  end

  test "signed-out requests don't read the file", %{dir: dir} do
    path = Path.join(dir, "notes.md")
    File.write!(path, "private")
    conn = build_conn() |> init_test_session(%{}) |> fetch(path)
    refute conn.status == 200
    refute conn.resp_body =~ "private"
  end
end
