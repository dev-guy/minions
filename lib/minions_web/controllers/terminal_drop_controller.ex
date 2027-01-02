defmodule MinionsWeb.TerminalDropController do
  @moduledoc "Keeps a copy of a file dropped on a terminal and answers with its path."
  use MinionsWeb, :controller

  def create(conn, %{"file" => %Plug.Upload{path: upload, filename: filename}}) do
    case Minions.TerminalDrops.store(upload, filename) do
      {:ok, path} ->
        json(conn, %{path: path})

      {:error, _} ->
        conn |> put_status(500) |> json(%{error: "Could not keep a copy of the file"})
    end
  end

  def create(conn, _params),
    do: conn |> put_status(400) |> json(%{error: "Drop a file to paste its path"})
end
