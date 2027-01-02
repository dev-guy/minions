defmodule Minions.DashboardTables do
  @moduledoc "Shared paging and short-lived snapshots for dashboard projections."

  use GenServer

  import Minions.Workflow.Store, only: [fail: 2]

  @page_size 25
  @ttl 15_000

  def start_link(_options), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

  @impl true
  def init(nil) do
    :ets.new(__MODULE__, [:named_table, :public, read_concurrency: true])
    schedule_cleanup()
    {:ok, nil}
  end

  @impl true
  def handle_info(:cleanup, state) do
    now = System.monotonic_time(:millisecond)
    :ets.select_delete(__MODULE__, [{{:_, :_, :_, :"$1"}, [{:"=<", :"$1", now}], [true]}])
    schedule_cleanup()
    {:noreply, state}
  end

  defp schedule_cleanup, do: Process.send_after(self(), :cleanup, @ttl)

  def snapshot(source, actor, params, read) do
    key = {source, actor.id}
    now = System.monotonic_time(:millisecond)

    requested = params["snapshot"]

    case :ets.lookup(__MODULE__, key) do
      [{^key, version, data, expires}] when expires > now and is_binary(requested) ->
        {version, data}

      _ ->
        data = read.()
        version = Integer.to_string(System.unique_integer([:positive, :monotonic]))
        :ets.insert(__MODULE__, {key, version, data, System.monotonic_time(:millisecond) + @ttl})
        {version, data}
    end
  end

  def expire(source), do: :ets.match_delete(__MODULE__, {{source, :_}, :_, :_, :_})

  def offset(params) do
    case Map.get(params, "offset", 0) do
      value when is_integer(value) and value >= 0 -> value
      _ -> fail("invalid_offset", "Invalid table offset.")
    end
  end

  def page(rows, offset, metadata, project \\ & &1) do
    {slice, extra} = rows |> Enum.slice(offset, @page_size + 1) |> Enum.split(@page_size)

    Map.merge(metadata, %{
      results: Enum.map(slice, project),
      offset: offset,
      limit: @page_size,
      hasMore: extra != [],
      count: length(rows)
    })
  end

  def sort(rows, sorts, values, fallback) do
    rows
    |> Enum.map(fn row -> {values.(row), fallback.(row), row} end)
    |> Enum.sort(fn {a, a_tie, _}, {b, b_tie, _} ->
      case Enum.find_value(sorts, &compare_column(&1, a, b)) do
        nil -> a_tie <= b_tie
        :before -> true
        :after -> false
      end
    end)
    |> Enum.map(&elem(&1, 2))
  end

  def sorts(%{"sort" => sorts}, fields) when is_list(sorts) do
    sorts
    |> Enum.take(length(fields))
    |> Enum.flat_map(fn
      %{"key" => key, "descending" => desc} when is_boolean(desc) ->
        case Enum.find(fields, &(Atom.to_string(&1) == key)) do
          nil -> []
          field -> [{field, desc}]
        end

      _ ->
        []
    end)
    |> Enum.uniq_by(&elem(&1, 0))
  end

  def sorts(_, _), do: []

  def natural(value) when is_binary(value) do
    value
    |> String.normalize(:nfd)
    |> String.downcase()
    |> String.replace(~r/\p{M}/u, "")
    |> then(&Regex.split(~r/(\d+)/, &1, include_captures: true, trim: true))
    |> Enum.map(fn part ->
      case Integer.parse(part) do
        {number, ""} -> {0, number}
        _ -> {1, part}
      end
    end)
  end

  def natural(value), do: value

  def contains?(_value, nil), do: true

  def contains?(value, needle) when is_binary(value),
    do: String.contains?(String.downcase(value), needle)

  def contains?(_value, _needle), do: false

  def text(value) when is_binary(value) do
    case value |> String.trim() |> String.downcase() do
      "" -> nil
      value -> value
    end
  end

  def text(_), do: nil

  defp compare_column({field, descending}, a, b) do
    case {a[field], b[field]} do
      {same, same} -> nil
      {nil, _} -> :after
      {_, nil} -> :before
      {left, right} -> compare_values(natural(left), natural(right), descending)
    end
  end

  defp compare_values(left, right, _descending) when left == right, do: nil

  defp compare_values(left, right, descending),
    do: if(left < right != descending, do: :before, else: :after)
end
