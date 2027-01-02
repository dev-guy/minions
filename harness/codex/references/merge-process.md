# Merge process

Shared by `merge-main`, `merge-branches`, and `create-release-candidate`. "Incoming" is the branch being
merged in, and "current" is the branch receiving it.

Run Git commands one at a time, and let each finish, hooks included. If Git reports a lock, stop and report
it. Don't delete the lock file.

## Before the first merge

Stop if tracked files have uncommitted changes, or if a merge, rebase, cherry-pick, or revert is under way.
Don't stash or discard anything; it's the user's work.

## Update a branch

Use `git pull --ff-only origin <branch>`. If the branches have diverged, stop and say so. If the branch exists
only locally, there's nothing to pull. Mention any local commits the remote doesn't have, because they'll go
out with the merge.

## Merge

1. **Start** with `git merge --no-commit --no-ff <incoming>`. Both options are needed: without `--no-ff`, Git
   can finish the merge before anyone has seen it. If it's already up to date, say so and move on.
2. **Generated files.** For a file the repository produces with a command, take the incoming version, or
   remove it if the incoming side did. If you aren't sure a file is generated, treat it as hand-written.
3. **Everything else.** Read the common ancestor and both sides (`git show :1:<path>`, `:2:`, `:3:`). Keep what
   each side meant to do. Never drop a change just to end the conflict. For a lockfile, settle the
   manifest first, take the incoming lockfile, then let the package manager update it.
4. **Regenerate** the generated files that conflicted, with the repository's own command, now that their
   sources are settled. Don't start anything that connects to a real database. If you can't regenerate one,
   leave the incoming version and say so.
5. **Check** that no conflicts or markers remain, using `git diff --name-only --diff-filter=U` and
   `git diff --cached --check`.
6. **Show the result:** both branches, how each conflict was settled, every judgment call, what was
   regenerated or couldn't be, and `git diff --stat HEAD`.
7. **Ask before committing**, unless the user chose to skip that. If they want changes, make them and show the
   result again. Skipping the question doesn't skip anything else here.
8. **Commit** with `git commit --no-edit --cleanup=strip`, including any new generated files. Never use `--no-verify`.

If something fails, stop where you are. Report the branch, the commit, and what is unfinished. Don't abort the
merge or reset; the user may want to look.
