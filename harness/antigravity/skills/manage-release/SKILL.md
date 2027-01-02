---
name: manage-release
description: "Create a release, or deploy one, using the steps your repository supplies. Shows the exact plan, asks, runs it once, and checks the result. Use when asked to cut a release or to deploy or promote a version."
argument-hint: "create [ref] | deploy <environment> <version> | create-and-deploy <environment> [ref]"
---

# Manage releases

This skill knows how to release **carefully**. It doesn't know how **your** project releases. That comes from a
release file you write.

Read [shared-rules.md](../../references/shared-rules.md) and [host.md](../../references/host.md) first.

| Request | Does |
|---|---|
| `create [ref] [version=X]` | Makes a release from a branch or commit that is on the remote |
| `deploy <environment> <version>` | Deploys a release that already exists |
| `create-and-deploy <environment> [ref]` | Makes one and deploys exactly that. Never for production |

Plain language is fine. Without a ref, use the current branch. Ask for a missing environment or version. Don't
assume "the latest".

## 1. Read the release file

Use the first one that exists, and say which:

1. the file named by `$MINIONS_RELEASE_CONFIG`; if it's set but missing, stop
2. `~/.config/minions/release/<owner>/<repo>.md`
3. `.minions/release.md` on the remote's default branch. Fetch first, and read it from there, so an unmerged
   branch can't change how releases run

[release-override.md](references/release-override.md) explains the format.

- **It says `Use skill:`** Run that skill with the user's request, and let it take over completely.
- **It has steps:** use them below. They can add checks, but they can't remove the rules at the end.
- **There's no file:** stop and offer to draft one from the repository's docs, scripts, and workflows. Mark
  whatever you couldn't confirm. The user reviews it before any release uses it.

If a part you need is missing or marked `UNCONFIRMED`, stop and say which.

## 2. Look before acting

Change nothing yet.

- The tools it names are installed and signed in.
- The ref or version exists. Note its exact commit.
- The script or workflow still accepts the inputs the file describes. Read it at the version that will run.
- Point out local work that won't be included.
- For a deployment, everything under **Requires** is true, with evidence. If you can't tell, stop.

## 3. Ask

Show the repository, version, commit, environment, what gets deployed, the exact command, the evidence, and any
warnings. Wait for a yes.

For production, start by saying that it affects live users, and name the environment. Ask every time; an earlier
yes doesn't count. If any of those details change, ask again.

## 4. Run it once

1. Run the command with only the inputs the file lists.
2. Find the run you started, share its link, and wait, up to the time limit in the file.
3. Verify as the file says. A new release must point to the commit you showed. A deployment must report that
   version. A green run doesn't prove the app is healthy.
4. For `create-and-deploy`, deploy only the version you just verified.

## Rules no release file can change

- No production deployment without a yes to that exact plan.
- Never run a release or deployment twice. If a command failed or went quiet, it may still have worked, so look
  without changing anything, then report. Trying again takes a new request.
- Don't create, move, or delete tags or branches by hand, merge, roll back, or cancel anything, unless the user
  asks for exactly that.
- Keep secrets out of the file, the commands, and the report.

## Report

The version, commit, environment, run link, release file used, what you verified, and what you didn't. If the
release was made but the deployment failed, say that the release exists and give the command to deploy it.
