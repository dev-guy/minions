defmodule Minions.Integrations.GitHubIssues do
  @moduledoc "Read-only GitHub Issues access with the repository's configured gh identity."
  require Ash.Query
  alias Minions.Integrations.GitHubIdentity
  alias Minions.LocalGit.Command
  alias Minions.Workflow.{Repository, TicketSystem}
  import Minions.Workflow.Store

  @repository ~r/\A[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_.-]{1,100}\z/
  @number ~r/\A[1-9]\d{0,18}\z/
  @page_size 25

  def configure(value) do
    repo =
      value
      |> String.trim()
      |> String.replace_prefix("https://github.com/", "")
      |> String.trim_trailing("/")

    validate!(repo)

    case api(repo, "repos/#{repo}") do
      %{"full_name" => name, "has_issues" => true} when is_binary(name) ->
        validate!(name)
        if String.downcase(name) != String.downcase(repo), do: unavailable()

        {:ok, system} =
          transaction(fn -> TicketSystem.register("github", String.downcase(name)) end)

        %{id: system.id}

      %{"has_issues" => false} ->
        fail("github_issues_disabled", "Issues are disabled for this repository.")

      _ ->
        unavailable()
    end
  end

  defp validate!(repo) do
    unless Regex.match?(@repository, repo) and not String.contains?(repo, "..") and
             not String.ends_with?(repo, "."),
           do: fail("invalid_repository", "Enter a GitHub repository as owner/repository.")
  end

  def search(_actor, system, term, cursor) do
    repo = system.scope
    number = term |> String.replace_prefix("#{repo}#", "") |> String.replace_prefix("#", "")

    if Regex.match?(@number, number) do
      case api(repo, "repos/#{repo}/issues/#{number}") do
        %{"pull_request" => _} -> {[], nil}
        result -> {[normalize(system, result)], nil}
      end
    else
      page = page(cursor)
      query = "repo:#{repo} is:issue in:title,body " <> Jason.encode!(term)

      case api(repo, "search/issues", q: query, per_page: @page_size, page: page) do
        %{"items" => items, "total_count" => count} when is_list(items) and is_integer(count) ->
          issues =
            items
            |> Enum.reject(&Map.has_key?(&1, "pull_request"))
            |> Enum.map(&normalize(system, &1))

          next = if page * @page_size < min(count, 1000), do: to_string(page + 1)
          {issues, next}

        _ ->
          unavailable()
      end
    end
  end

  defp page(nil), do: 1

  defp page(cursor) do
    case Integer.parse(cursor) do
      {page, ""} when page in 1..40 -> page
      _ -> fail("invalid_cursor", "Search again to restart pagination.")
    end
  end

  def fetch(_actor, system, number) do
    unless Regex.match?(@number, number),
      do: fail("invalid_issue", "Choose a GitHub issue number.")

    issue = api(system.scope, "repos/#{system.scope}/issues/#{number}")

    if Map.has_key?(issue, "pull_request"),
      do: fail("not_issue", "This is a pull request. Choose a GitHub issue.")

    normalize(system, issue)
  end

  defp api(repo, path, params \\ []) do
    validate!(repo)

    repository =
      Repository
      |> Ash.Query.filter(string_downcase(name) == ^String.downcase(repo))
      |> Ash.read_one!()

    env = GitHubIdentity.env(repository)
    runner = Application.get_env(:minions, :github_issues_command, &Command.run/3)

    args =
      ["api", "--hostname", "github.com", "--method", "GET", path] ++
        Enum.flat_map(params, fn {key, value} -> ["-f", "#{key}=#{value}"] end)

    with {body, 0} <- runner.("gh", args, env: env, stderr_to_stdout: false, timeout: 15_000),
         {:ok, result} when is_map(result) <- Jason.decode(body) do
      result
    else
      _ -> unavailable()
    end
  end

  defp unavailable,
    do:
      fail(
        "github_issues_failed",
        "Could not read GitHub Issues. Check the repository, issue number and gh login."
      )

  defp normalize(
         system,
         %{"number" => number, "id" => id, "title" => title, "html_url" => url} = issue
       )
       when is_integer(number) and number > 0 and is_integer(id) and is_binary(title) and
              is_binary(url) do
    expected = TicketSystem.url(system, to_string(number))
    if String.downcase(url) != expected, do: unavailable()

    %{
      external_id: to_string(id),
      identifier: TicketSystem.identifier(system, to_string(number)),
      url: expected,
      title: title,
      description: issue["body"],
      assignee: get_in(issue, ["assignee", "login"]),
      linear_created_at: issue["created_at"],
      linear_status: if(issue["state"] == "closed", do: "Closed", else: "Open"),
      linear_state_type: if(issue["state"] == "closed", do: "completed", else: "active")
    }
  end

  defp normalize(_, _), do: unavailable()
end
