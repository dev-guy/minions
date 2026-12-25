defmodule Minions.Agents.SkillSources do
  @moduledoc """
  Reads the choices and facts skill forms can use: the latest GitHub release, recent
  releases, the checkout's tags, its remote branches and the saved plans. Each read returns
  `{:ok, value}` or `{:error, message}` and never raises, so a form can still open
  when GitHub is unreachable.
  """
  alias Minions.Agents.SkillCache
  alias Minions.LocalGit.Command
  alias Minions.Workflow.Plan

  @releases 30
  @tags 50
  @branches 100

  @doc "The latest published release as `%{tag, name, url}`, or nil when there is none."
  def latest_release(repository) when is_binary(repository) do
    SkillCache.fetch({:latest_release, repository}, fn ->
      case gh(["repos/#{repository}/releases/latest"]) do
        {:ok, release} -> {:ok, release(release)}
        {:error, :not_found} -> {:ok, nil}
        {:error, message} -> {:error, message}
      end
    end)
  end

  def latest_release(_), do: {:error, "This checkout has no GitHub repository."}

  @doc "Recent releases, newest first, as select options. Drafts are left out."
  def releases(repository) when is_binary(repository) do
    SkillCache.fetch({:releases, repository}, fn ->
      case gh(["repos/#{repository}/releases?per_page=#{@releases}"]) do
        {:ok, releases} when is_list(releases) ->
          {:ok,
           for %{"draft" => false} = release <- releases do
             %{tag: tag, name: name} = release(release)
             label = if name in [nil, "", tag], do: tag, else: "#{tag} — #{name}"
             label = if release["prerelease"], do: label <> " (pre-release)", else: label
             %{value: tag, label: label}
           end}

        {:ok, _} ->
          {:error, "GitHub returned an unexpected release list."}

        {:error, :not_found} ->
          {:error, "GitHub could not find #{repository}."}

        {:error, message} ->
          {:error, message}
      end
    end)
  end

  def releases(_), do: {:error, "This checkout has no GitHub repository."}

  @doc "The nearest tag reachable from the checkout's HEAD, or nil when there is none."
  def nearest_tag(path) do
    case git(path, ["describe", "--tags", "--abbrev=0"]) do
      {:ok, tag} -> {:ok, tag}
      {:error, _} -> {:ok, nil}
    end
  end

  @doc "The checkout's tags, newest first, as select options."
  def tags(path) do
    with {:ok, output} <-
           git(path, [
             "for-each-ref",
             "--sort=-creatordate",
             "--count=#{@tags}",
             "--format=%(refname:short)",
             "refs/tags"
           ]),
         do: {:ok, options(output)}
  end

  @doc "Branches on origin as last fetched, most recently committed first, as select options."
  def branches(path) do
    with {:ok, output} <-
           git(path, [
             "for-each-ref",
             "--sort=-committerdate",
             "--count=#{@branches}",
             "--format=%(refname:lstrip=3)",
             "refs/remotes/origin"
           ]),
         do: {:ok, output |> lines() |> Enum.reject(&(&1 == "HEAD")) |> Enum.map(&option/1)}
  end

  @doc """
  Every plan as select options, active plans first and newest first within each group.
  The value is the plan's ID, since two plans can share a name.
  """
  def plans do
    # Any signed-in user can read every plan, and only they can open a skill form.
    case Ash.read(Plan, action: :list, authorize?: false) do
      {:ok, plans} ->
        {active, inactive} = Enum.split_with(plans, & &1.active)

        {:ok,
         Enum.map(active, &%{value: &1.id, label: &1.name}) ++
           Enum.map(inactive, &%{value: &1.id, label: "#{&1.name} (inactive)"})}

      {:error, _} ->
        {:error, "Could not read the plans."}
    end
  end

  defp release(release),
    do: %{tag: release["tag_name"], name: release["name"], url: release["html_url"]}

  defp options(output), do: output |> lines() |> Enum.map(&option/1)
  defp option(value), do: %{value: value, label: value}
  defp lines(output), do: String.split(output, "\n", trim: true)

  defp git(path, args) do
    case Command.git(path, args) do
      {output, 0} -> {:ok, output}
      _ -> {:error, "Git could not read #{hd(args)} in this checkout."}
    end
  rescue
    Minions.Workflow.Error -> {:error, "Git could not read this checkout."}
  end

  defp gh(args) do
    runner = Application.get_env(:minions, :skill_sources_command, &Command.run/3)

    case runner.("gh", ["api", "--hostname", "github.com" | args],
           timeout: 15_000,
           stderr: :on_failure
         ) do
      {output, 0} ->
        {:ok, Jason.decode!(output)}

      {output, _} ->
        if output =~ "HTTP 404",
          do: {:error, :not_found},
          else:
            {:error,
             "Could not read GitHub releases. Check gh auth status and repository access."}
    end
  rescue
    Minions.Workflow.Error ->
      {:error, "Could not read GitHub releases. Check gh auth status and network access."}

    Jason.DecodeError ->
      {:error, "GitHub returned an unreadable release response."}
  end
end
