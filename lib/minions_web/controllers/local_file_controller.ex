defmodule MinionsWeb.LocalFileController do
  use MinionsWeb, :controller

  # Reads a Markdown or JSON file from this machine's disk for the read-only
  # viewers. Only an absolute path with one of these extensions that names an
  # existing regular file is read. A symlink is followed only when what it
  # points to has the same extension, so a link named notes.md can't expose
  # some other file.
  @megabyte 1024 * 1024
  @max_bytes %{".md" => 2 * @megabyte, ".json" => 50 * @megabyte}
  @max_links 16

  def show(conn, %{"path" => path}) when is_binary(path) do
    with :ok <- check_name(path),
         type = extension(path),
         {:ok, target, size} <- resolve(Path.expand(path), type, @max_links),
         {:ok, content} <- read(target, size, @max_bytes[type]) do
      json(conn, %{path: path, name: Path.basename(path), content: content})
    else
      {:error, status, message} -> error(conn, status, message)
    end
  end

  def show(conn, _params), do: error(conn, 400, "Give the path of a Markdown or JSON file")

  defp check_name(path) do
    cond do
      String.contains?(path, <<0>>) ->
        {:error, 400, "That isn't a valid path"}

      Path.type(path) != :absolute ->
        {:error, 400, "The path must start at /"}

      not is_map_key(@max_bytes, extension(path)) ->
        {:error, 400, "Only files ending in .md or .json can be opened"}

      true ->
        :ok
    end
  end

  defp extension(path), do: path |> Path.extname() |> String.downcase()

  defp resolve(_path, _type, 0), do: {:error, 404, "That file links to itself too many times"}

  defp resolve(path, type, links) do
    case File.lstat(path) do
      {:ok, %File.Stat{type: :regular, size: size}} ->
        {:ok, path, size}

      {:ok, %File.Stat{type: :symlink}} ->
        with {:ok, link} <- File.read_link(path),
             target = Path.expand(link, Path.dirname(path)),
             true <- extension(target) == type do
          resolve(target, type, links - 1)
        else
          _ -> {:error, 404, "That file links to something that isn't a #{type} file"}
        end

      {:ok, _} ->
        {:error, 404, "That isn't a file"}

      {:error, _} ->
        {:error, 404, "There's no such file"}
    end
  end

  defp read(_path, size, max_bytes) when size > max_bytes, do: too_large(max_bytes)

  # The file may have grown since its size was checked, so this reads at most
  # one byte past the limit.
  defp read(path, _size, max_bytes) do
    case File.open(path, [:read, :binary], &IO.binread(&1, max_bytes + 1)) do
      {:ok, data} when is_binary(data) and byte_size(data) > max_bytes ->
        too_large(max_bytes)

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

  defp too_large(max_bytes),
    do: {:error, 413, "The file is larger than #{div(max_bytes, @megabyte)} MB"}

  defp error(conn, status, message),
    do: conn |> put_status(status) |> json(%{error: message})
end
