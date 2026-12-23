defmodule MinionsWeb.MarkdownFileController do
  use MinionsWeb, :controller

  # Reads a Markdown file from this machine's disk for the read-only viewer.
  # Only an absolute path ending in .md that names an existing regular file is
  # read. A symlink is followed only when what it points to also ends in .md,
  # so a link named notes.md can't expose some other file.
  @max_bytes 2 * 1024 * 1024
  @max_links 16

  def show(conn, %{"path" => path}) when is_binary(path) do
    with :ok <- check_name(path),
         {:ok, target} <- resolve(Path.expand(path), @max_links),
         {:ok, content} <- read(target) do
      json(conn, %{path: path, name: Path.basename(path), content: content})
    else
      {:error, status, message} -> error(conn, status, message)
    end
  end

  def show(conn, _params), do: error(conn, 400, "Give the path of a Markdown file")

  defp check_name(path) do
    cond do
      String.contains?(path, <<0>>) -> {:error, 400, "That isn't a valid path"}
      Path.type(path) != :absolute -> {:error, 400, "The path must start at /"}
      not markdown?(path) -> {:error, 400, "Only files ending in .md can be opened"}
      true -> :ok
    end
  end

  defp markdown?(path), do: String.downcase(Path.extname(path)) == ".md"

  defp resolve(_path, 0), do: {:error, 404, "That file links to itself too many times"}

  defp resolve(path, links) do
    case File.lstat(path) do
      {:ok, %File.Stat{type: :regular}} ->
        {:ok, path}

      {:ok, %File.Stat{type: :symlink}} ->
        with {:ok, link} <- File.read_link(path),
             target = Path.expand(link, Path.dirname(path)),
             true <- markdown?(target) do
          resolve(target, links - 1)
        else
          _ -> {:error, 404, "That file links to something that isn't a Markdown file"}
        end

      {:ok, _} ->
        {:error, 404, "That isn't a file"}

      {:error, _} ->
        {:error, 404, "There's no such file"}
    end
  end

  # Reads at most one byte past the limit, so a huge file isn't loaded whole.
  defp read(path) do
    case File.open(path, [:read, :binary], &IO.binread(&1, @max_bytes + 1)) do
      {:ok, data} when is_binary(data) and byte_size(data) > @max_bytes ->
        {:error, 413, "The file is larger than #{div(@max_bytes, 1024 * 1024)} MB"}

      {:ok, data} when is_binary(data) ->
        if String.valid?(data),
          do: {:ok, data},
          else: {:error, 422, "The file isn't UTF-8 text"}

      {:ok, _eof} ->
        {:ok, ""}

      {:error, _} ->
        {:error, 403, "Couldn't read the file"}
    end
  end

  defp error(conn, status, message),
    do: conn |> put_status(status) |> json(%{error: message})
end
