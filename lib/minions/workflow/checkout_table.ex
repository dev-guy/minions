defmodule Minions.Workflow.CheckoutTable do
  @moduledoc "The shared projection for Development, Checkouts and Pull Requests."

  alias Minions.DashboardTables, as: Tables
  alias Minions.Workflow.{Checkout, PrReport, PullRequest, Repository, Reservation, ScanRoot}
  import Minions.Workflow.Store, only: [fail: 2]
  require Ash.Query

  @statuses ~w(new ready in_development awaiting_testing ready_for_review awaiting_reviews reviews_returned
    addressing_reviews awaiting_human_approval approved ready_for_qa in_qa merged done)
  @checkout_sorts ~w(priority approvals gitStatus branch status checkout root repository ticket)a
  @pr_sorts ~w(number title checkout branch gitStatus status ticket repository approval checks conflicts)a
  @fields ~w(id path title comment kind branch dirty local_commits upstream_gone available pr_url pr_number pr_title
    pr_error pr_review_decision pr_approvals pr_approval_synced_at repository_id error
    observed_at last_terminal_used_at removed_at has_git)a

  @report_fields ~w(id url pr_health_checked_at pr_health_head_sha review_check_has_merge_conflicts
    review_check_checks_passed review_check_failed_checks review_check_status review_check_started_at
    review_check_text review_check_actionable review_check_reviewers review_check_error review_check_output
    review_checked_at review_check_login review_check_head_sha)a

  def page(%{"view" => view} = params, actor)
      when view in ~w(work checkouts pullRequests) do
    offset = Tables.offset(params)
    filters = params["filters"] || %{}
    {version, all} = Tables.snapshot(:checkouts, actor, params, fn -> read(actor) end)
    base = Enum.filter(all, &included?(&1, view))
    matched = filter(base, filters, view)
    summary = summary(matched, filters["approvalIds"])
    rows = matched |> quick_filter(filters) |> sort(params, view)

    case params do
      %{"locate" => target} ->
        index = Enum.find_index(rows, &(&1.dir.id == target))
        %{offset: index && div(index, 25) * 25, snapshot: version}

      %{"targets" => true} ->
        %{
          targets: Enum.map(rows, &target/1),
          names: base |> Enum.map(& &1.values.checkout) |> Enum.uniq(),
          repositories:
            base |> Enum.map(& &1.values.repository) |> Enum.reject(&is_nil/1) |> Enum.uniq()
        }

      _ ->
        Tables.page(
          rows,
          offset,
          %{
            snapshot: version,
            total: length(base),
            summary: summary,
            active: Enum.any?(base, &running_review?/1)
          },
          &serialize/1
        )
    end
  end

  def page(_, _), do: fail("invalid_view", "Choose a checkout table.")

  def session_context(actor) do
    checkouts = actor |> read() |> Enum.reject(& &1.dir.removed_at)
    owner_id = actor.id

    sessions =
      Minions.Agents.Session
      |> Ash.Query.filter(owner_id == ^owner_id and is_nil(closed_at))
      |> Ash.Query.load(reservation: [work_item: :ticket])
      |> Ash.read!(actor: actor)

    session_ids = Enum.map(sessions, & &1.id)

    runs =
      Minions.Agents.ActionRun
      |> Ash.Query.filter(session_id in ^session_ids)
      |> Ash.read!(actor: actor)
      |> Map.new(&{&1.session_id, &1})

    %{
      paths: Map.new(checkouts, &{&1.dir.path, &1}),
      ids: Map.new(checkouts, &{&1.dir.id, &1}),
      identifiers:
        checkouts |> Enum.flat_map(& &1.tickets) |> Map.new(&{String.downcase(&1.identifier), &1}),
      tickets:
        Map.new(sessions, fn session ->
          reservation = session.reservation
          {session.id, reservation && reservation.work_item.ticket}
        end),
      names:
        Map.new(
          sessions,
          &{&1.id, &1.name || Minions.Agents.SessionTable.terminal_name(runs[&1.id])}
        )
    }
  end

  defp read(actor) do
    checkouts = Ash.read!(Checkout, actor: actor, load: [:has_git, :has_open_session])

    reservations =
      Reservation
      |> Ash.Query.filter(is_nil(released_at))
      |> Ash.Query.load(work_item: [:ticket, :additional_tickets])
      |> Ash.read!(actor: actor)
      |> Map.new(&{&1.checkout_id, &1.work_item})

    prs = PullRequest |> Ash.read!(actor: actor) |> Map.new(&{{&1.work_item_id, &1.head}, &1})
    reports = PrReport |> Ash.read!(actor: actor) |> Map.new(&{String.downcase(&1.url), &1})
    repos = Repository |> Ash.read!(actor: actor) |> Map.new(&{&1.id, &1.name})

    roots =
      ScanRoot
      |> Ash.read!(actor: actor)
      |> Enum.map(fn root ->
        if root.path == "/", do: "/", else: String.trim_trailing(root.path, "/")
      end)
      |> Enum.sort_by(&byte_size/1, :desc)

    Enum.map(checkouts, fn dir ->
      root =
        Enum.find(
          roots,
          &(dir.path == &1 or
              String.starts_with?(dir.path, if(&1 == "/", do: "/", else: &1 <> "/")))
        )

      item = reservations[dir.id]
      pr = item && prs[{item.id, dir.branch}]
      url = dir.pr_url || (pr && pr.url)
      report = url && reports[String.downcase(url)]
      project(dir, item, pr, url, report, repos[dir.repository_id], root)
    end)
  end

  defp project(dir, item, pr, url, report, repository, root) do
    tickets =
      if item, do: Enum.uniq_by([item.ticket | item.additional_tickets], & &1.id), else: []

    {pr_state, draft} = pr_state(dir, pr)
    pr_status = pr_status(url, pr_state, draft)
    approval = approval(dir)
    {checks, conflicts, analysis} = health(report, pr, pr_state, dir, url)
    git = git_tags(dir)

    %{
      dir: dir,
      item: item,
      tickets: tickets,
      url: url,
      pr_state: pr_state,
      head_sha: if(pr && pr.url == url, do: pr.head_sha),
      report: report,
      body: dir.pr_url && dir.pr_body,
      pr_status: pr_status,
      approval: approval,
      checks: checks,
      conflicts: conflicts,
      analysis: analysis,
      git: git,
      values: %{
        checkout: dir.title || Path.basename(dir.path),
        root: root,
        repository: repository,
        branch: dir.branch,
        gitStatus:
          if(git,
            do:
              if(dir.dirty, do: 2, else: 0) +
                if(dir.upstream_gone or dir.local_commits > 0, do: 1, else: 0)
          ),
        priority: if(item && item.priority != 0, do: item.priority),
        approvals: if(approval, do: length(dir.pr_approvals)),
        status: item && Enum.find_index(@statuses, &(&1 == item.status)),
        ticket: ticket_key(List.first(tickets)),
        number: if(dir.pr_url, do: dir.pr_number, else: pr && pr.number),
        title: if(dir.pr_url, do: dir.pr_title, else: pr && pr.title),
        approval: Enum.find_index(~w(approved awaiting none changes), &(&1 == approval)),
        checks:
          case checks do
            true -> 0
            false -> 1
            nil -> nil
          end,
        conflicts:
          case conflicts do
            true -> 1
            false -> 0
            nil -> nil
          end
      }
    }
  end

  defp included?(row, "pullRequests"), do: is_nil(row.dir.removed_at) and not is_nil(row.url)
  defp included?(row, _), do: is_nil(row.dir.removed_at) and row.dir.kind != "root"

  defp filter(rows, filters, view) do
    name = Tables.text(filters["name"])
    exact = name && Enum.any?(rows, &(String.downcase(&1.values.checkout) == name))

    present_repos = MapSet.new(rows, & &1.values.repository)
    repos = Enum.filter(filters["repositories"] || [], &MapSet.member?(present_repos, &1))

    git = Enum.filter(filters["git"] || [], &(&1 in ~w(clean uncommitted local gone)))
    pr_status = filters["prStatus"] || []
    statuses = Enum.filter(filters["statuses"] || [], &(&1 in @statuses))
    branch = Tables.text(filters["branch"])
    number = Tables.text(filters["number"])
    ticket = Tables.text(filters["ticket"])
    text = Tables.text(filters["text"])
    reserved = filters["reservation"]

    Enum.filter(rows, fn row ->
      values = row.values

      matches_name?(values.checkout, name, exact) and
        (repos == [] or values.repository in repos) and
        (git == [] or Enum.any?(row.git || [], &(&1 in git))) and
        matches_pr_status?(row, pr_status) and
        (statuses == [] or (row.item && row.item.status in statuses) == true) and
        (is_nil(branch) or
           ((view == "pullRequests" or not is_nil(row.dir.repository_id)) and
              Tables.contains?(values.branch, branch))) and
        (is_nil(number) or
           (not is_nil(values.number) and Tables.contains?(to_string(values.number), number))) and
        (is_nil(ticket) or Enum.any?(row.tickets, &Tables.contains?(&1.identifier, ticket))) and
        matches_text?(row, view, text) and
        matches_reservation?(row.item, reserved) and
        matches_sessions?(row.dir.has_open_session, filters["sessions"]) and
        matches_choice?(row.approval, filters["approval"]) and
        matches_choice?(row.analysis, filters["analysis"]) and
        matches_boolean?(row.checks, filters["checks"]) and
        matches_boolean?(row.conflicts, filters["conflicts"])
    end)
  end

  defp matches_name?(_, nil, _), do: true
  defp matches_name?(name, needle, true), do: String.downcase(name) == needle

  defp matches_name?(name, needle, _),
    do:
      fuzzy?(
        String.graphemes(String.downcase(name)),
        String.graphemes(String.replace(needle, ~r/\s+/, ""))
      )

  defp fuzzy?(_, []), do: true
  defp fuzzy?([], _), do: false
  defp fuzzy?([char | rest], [char | needle]), do: fuzzy?(rest, needle)
  defp fuzzy?([_ | rest], needle), do: fuzzy?(rest, needle)

  defp matches_text?(_, _, nil), do: true

  defp matches_text?(row, "pullRequests", text),
    do: Enum.any?([row.values.title, row.body], &Tables.contains?(&1, text))

  defp matches_text?(row, _, text),
    do:
      Enum.any?(
        row.tickets,
        &(Tables.contains?(&1.title, text) or Tables.contains?(&1.description, text))
      )

  defp matches_pr_status?(_, []), do: true

  defp matches_pr_status?(row, choices) do
    row.pr_status in choices or
      ("Approved" in choices and row.pr_status in ~w(Open Draft) and row.approval == "approved")
  end

  defp matches_reservation?(item, "reserved"), do: not is_nil(item)
  defp matches_reservation?(item, "unreserved"), do: is_nil(item)
  defp matches_reservation?(_, _), do: true
  defp matches_sessions?(open?, "some"), do: open?
  defp matches_sessions?(open?, "none"), do: not open?
  defp matches_sessions?(_, _), do: true
  defp matches_choice?(value, expected), do: expected in [nil, ""] or value == expected
  defp matches_boolean?(value, "yes"), do: value == true
  defp matches_boolean?(value, "no"), do: value == false
  defp matches_boolean?(_, _), do: true

  def ticket_key(nil), do: nil

  def ticket_key(%{team_key: key, ticket_number: number})
      when is_binary(key) and is_integer(number), do: [Tables.natural(key), number]

  def ticket_key(ticket) do
    case Regex.run(~r/^(.+)-(\d+)$/, ticket.identifier) do
      [_, key, number] -> [Tables.natural(key), String.to_integer(number)]
      _ -> [Tables.natural(ticket.identifier)]
    end
  end

  defp pr_state(%{pr_url: url, pr_error: nil} = dir, _) when is_binary(url),
    do: {dir.pr_state, dir.pr_draft}

  defp pr_state(%{pr_url: url}, _) when is_binary(url), do: {nil, nil}
  defp pr_state(_, %{error: nil} = pr), do: {pr.state, pr.draft}
  defp pr_state(_, _), do: {nil, nil}

  defp pr_status(nil, _, _), do: "No PR"
  defp pr_status(_, "MERGED", _), do: "Merged"
  defp pr_status(_, "CLOSED", _), do: "Closed"
  defp pr_status(_, "OPEN", true), do: "Draft"
  defp pr_status(_, "OPEN", false), do: "Open"
  defp pr_status(_, _, _), do: "Unknown"

  defp approval(%{pr_url: url, pr_error: nil, pr_approval_synced_at: synced} = dir)
       when is_binary(url) and not is_nil(synced) do
    case dir.pr_review_decision do
      "APPROVED" -> "approved"
      "CHANGES_REQUESTED" -> "changes"
      "REVIEW_REQUIRED" -> "awaiting"
      nil when dir.pr_approvals != [] -> "approved"
      _ -> "none"
    end
  end

  defp approval(_), do: nil

  defp git_tags(%{available: true, repository_id: repo} = dir) when is_binary(repo) do
    [
      dir.dirty && "uncommitted",
      dir.upstream_gone && "gone",
      not dir.upstream_gone && dir.local_commits > 0 && "local",
      not dir.dirty && not dir.upstream_gone && dir.local_commits == 0 && "clean"
    ]
    |> Enum.filter(& &1)
  end

  defp git_tags(_), do: nil

  defp health(nil, _, _, _, _), do: {nil, nil, "unknown"}

  defp health(report, pr, state, dir, url) do
    head = if pr && pr.url == url, do: pr.head_sha
    current = report.pr_health_checked_at && (is_nil(head) or report.pr_health_head_sha == head)
    checks = if current, do: report.review_check_checks_passed
    conflicts = if current && state != "MERGED", do: report.review_check_has_merge_conflicts

    analysis =
      if report.review_check_status == "complete" and
           is_boolean(report.review_check_actionable) and
           (is_nil(report.review_check_text) or is_nil(head) or
              report.review_check_head_sha == head) do
        if report.review_check_actionable or
             ((is_nil(dir.pr_error) and dir.pr_approval_synced_at) &&
                dir.pr_review_decision == "CHANGES_REQUESTED") == true,
           do: "attention",
           else: "clear"
      else
        "unknown"
      end

    {checks, conflicts, analysis}
  end

  defp summary(rows, approvals) do
    approvals = MapSet.new(approvals || [])

    %{
      testing: Enum.count(rows, &(&1.item && &1.item.status == "awaiting_testing")),
      development: Enum.count(rows, &(&1.item && &1.item.status == "in_development")),
      approval: Enum.count(rows, &MapSet.member?(approvals, &1.dir.id))
    }
  end

  defp quick_filter(rows, %{"quick" => "testing"}),
    do: Enum.filter(rows, &(&1.item && &1.item.status == "awaiting_testing"))

  defp quick_filter(rows, %{"quick" => "development"}),
    do: Enum.filter(rows, &(&1.item && &1.item.status == "in_development"))

  defp quick_filter(rows, %{"quick" => "approval"} = filters) do
    ids = MapSet.new(filters["approvalIds"] || [])
    Enum.filter(rows, &MapSet.member?(ids, &1.dir.id))
  end

  defp quick_filter(rows, _), do: rows

  defp sort(rows, params, view) do
    fields = if view == "pullRequests", do: @pr_sorts, else: @checkout_sorts
    sorts = Tables.sorts(params, fields)
    group = fn row -> if view == "work" && row.item, do: 0, else: 1 end

    rows
    |> Enum.group_by(group)
    |> Enum.sort_by(&elem(&1, 0))
    |> Enum.flat_map(fn {_, group} ->
      values = fn row ->
        cond do
          view == "pullRequests" -> %{row.values | status: row.pr_status}
          !row.dir.repository_id -> %{row.values | branch: nil}
          true -> row.values
        end
      end

      Tables.sort(group, sorts, values, &{Tables.natural(&1.dir.path), &1.dir.id})
    end)
  end

  defp target(row), do: %{id: row.dir.id, label: row.values.checkout}

  defp serialize(row) do
    Map.merge(fields(row.dir, @fields), %{
      "checkoutName" => row.values.checkout,
      "repositoryName" => row.values.repository,
      "rootPath" => row.values.root,
      "workItemId" => row.item && row.item.id,
      "prStatus" => row.pr_status,
      "approvalState" => row.approval,
      "gitStatuses" => row.git,
      "pullRequest" =>
        row.url &&
          %{
            url: row.url,
            number: row.values.number,
            title: row.values.title,
            state: row.pr_state,
            headSha: row.head_sha
          },
      "report" => row.report && fields(row.report, @report_fields)
    })
  end

  defp fields(record, keys) do
    record
    |> Map.take(keys)
    |> Map.new(fn {key, value} -> {camelize(key), value} end)
  end

  defp running_review?(%{
         report: %{review_check_status: "running", review_check_started_at: %DateTime{} = started}
       }) do
    DateTime.diff(DateTime.utc_now(), started, :second) < 20 * 60
  end

  defp running_review?(_), do: false

  defp camelize(key) do
    [first | rest] = key |> Atom.to_string() |> String.split("_")
    Enum.join([first | Enum.map(rest, &String.capitalize/1)])
  end
end
