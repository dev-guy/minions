defmodule Minions.Repo.Migrations.ScanRootScan do
  @moduledoc """
  Lets each scan root opt out of scans, and registers existing roots as
  checkouts of kind "root" so sessions can start in them. New roots are
  registered when they're added.
  """

  use Ecto.Migration

  def up do
    alter table(:scan_roots) do
      add(:scan, :boolean, null: false, default: true)
    end

    execute("""
    INSERT INTO checkouts (id, path, kind, title, dirty, local_commits, upstream_gone,
      available, pr_approvals, inserted_at, updated_at)
    SELECT gen_random_uuid(), path, 'root',
      left(COALESCE(substring(path from '[^/]+$'), path), 120),
      false, 0, false, true, '{}', now() AT TIME ZONE 'utc', now() AT TIME ZONE 'utc'
    FROM scan_roots
    ON CONFLICT (path) DO NOTHING
    """)
  end

  # Root checkouts stay: sessions may refer to them.
  def down do
    alter table(:scan_roots) do
      remove(:scan)
    end
  end
end
