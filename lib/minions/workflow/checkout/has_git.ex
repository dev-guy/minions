defmodule Minions.Workflow.Checkout.HasGit do
  @moduledoc """
  Whether the folder has its own `.git`. A checkout with a repository does; any
  other folder is looked at, since a scan only registers GitHub repositories.
  """
  use Ash.Resource.Calculation

  @impl true
  def load(_query, _opts, _context), do: [:path, :repository_id]

  @impl true
  def calculate(checkouts, _opts, _context) do
    Enum.map(checkouts, &(not is_nil(&1.repository_id) or git?(&1.path)))
  end

  # A worktree's .git is a file.
  def git?(path), do: File.exists?(Path.join(path, ".git"))
end
