defmodule Minions.TerminalDrops do
  @moduledoc """
  Copies of files dropped on a terminal. Browsers never reveal where a dropped
  file lives, so the agent gets a copy's path. Each copy has its own private
  folder; copies older than a day are deleted at startup and every hour.
  """
  use GenServer
  require Logger

  @interval_ms :timer.hours(1)
  @max_age_seconds 24 * 60 * 60

  def start_link(opts), do: GenServer.start_link(__MODULE__, opts, name: __MODULE__)

  @doc "The folder that holds every copy."
  def root,
    do:
      Application.get_env(:minions, :terminal_drops_dir) ||
        Path.join(System.tmp_dir!(), "minions-drops")

  @doc "Copies the file at `source` under the dropped file's name; returns the copy's path."
  def store(source, filename) do
    folder = Path.join(root(), Base.url_encode64(:crypto.strong_rand_bytes(9), padding: false))
    path = Path.join(folder, file_name(filename))

    with :ok <- File.mkdir_p(folder),
         :ok <- File.chmod(root(), 0o700),
         :ok <- File.chmod(folder, 0o700),
         :ok <- File.cp(source, path),
         do: {:ok, path}
  end

  @doc "Deletes the copies whose folders are older than `max_age_seconds`."
  def prune(max_age_seconds \\ @max_age_seconds, now \\ System.os_time(:second)) do
    case File.ls(root()) do
      {:ok, names} ->
        names
        |> Enum.map(&Path.join(root(), &1))
        |> Enum.filter(fn folder ->
          match?(
            {:ok, %{mtime: mtime}} when mtime < now - max_age_seconds,
            File.lstat(folder, time: :posix)
          )
        end)
        |> Enum.each(&File.rm_rf/1)

      {:error, _} ->
        :ok
    end
  end

  @impl true
  def init(_opts), do: {:ok, nil, {:continue, :prune}}

  @impl true
  def handle_continue(:prune, state), do: {:noreply, prune_and_schedule(state)}

  @impl true
  def handle_info(:prune, state), do: {:noreply, prune_and_schedule(state)}

  # The next run is scheduled whatever this one does, so one failure can't
  # stop the cleanup.
  defp prune_and_schedule(state) do
    try do
      prune()
    rescue
      error -> Logger.warning("Could not delete old dropped files: #{Exception.message(error)}")
    end

    Process.send_after(self(), :prune, @interval_ms)
    state
  end

  # Keeps the file's own name, minus anything that could leave its folder.
  defp file_name(name) do
    name
    |> to_string()
    |> Path.basename()
    |> String.replace(~r/[\x00-\x1f\/\\]/, "_")
    |> case do
      name when name in ["", ".", ".."] -> "file"
      name -> name
    end
  end
end
