# minions for Claude Code

Skills that take a ticket from an idea to a release. Each one asks before it pushes, posts, or deploys.

## Install

From the root of the minions repository:

```sh
claude plugin marketplace add "$PWD/harness"
claude plugin install minions@minions-plugins
```

Then start a new session and type a command, such as `/minions:implement-ticket ABC-123`.

## Do the work

| Skill | Does |
|---|---|
| `/minions:create-ticket [notes]` | Turns rough notes into a Linear ticket |
| `/minions:implement-ticket <ticket> [pr]` | Creates the branch, adds diagrams to the ticket, builds it, and offers a review |
| `/minions:review-and-fix` | Reviews your local work and fixes what you pick, until nothing is left. Never commits |
| `/minions:review-pr [PR] [post] [reviewers]` | Reviews a pull request or branch, and checks every finding before reporting it |
| `/minions:run-bot-reviews <PR> reviewers: <names> [config: <file>]` | Gets reviews from your team's Slack bots and helps you act on them |
| `/minions:check-pr-feedback <PR>` | Lists feedback you haven't answered |
| `/minions:merge-main <branch>...` | Merges `main` into branches, and asks before each commit and push |
| `/minions:merge-branches <branch>...` | Merges branches into the current one. Never pushes |
| `/minions:create-release-candidate <name> <branch>...` | Creates a branch from `main` and merges others into it. Never pushes |
| `/minions:manage-release <request>` | Creates or deploys a release with your steps, after you confirm the plan |
| `/minions:send-release-notes <name> <ticket>...` | Sends you a Slack message listing a release's tickets |
| `/minions:coordinate-plan <plan>` | Moves a Minions plan forward, one approved step at a time |
| `/minions:find-blind-spots` | Gets a second look at whatever you're doing |

## Used by the others

You can also run these yourself: `review-changes` (one demanding review), `check-change-size`, `check-standards`,
`frontend-architecture-guide`, `api-design-guide`, `testing-guide`, and `ui-guide`.

`review-pr` picks reviewers from [agents/](agents) to suit the change. [The review process](references/review-process.md)
lists when each one runs and the name to use to ask for it, as in `/minions:review-pr 42 tests api`.

## Set up

| For | You need |
|---|---|
| Most skills | `git`, Python 3, and `gh`, signed in |
| Tickets and release notes | Linear, and Slack for the notes, connected to Claude Code |
| `run-bot-reviews` | Slack, and a configuration file that maps your repositories, channels, people, and bots. Pass it as `config:`, or save it as `~/.config/minions/bot-reviews.md`. Start from [the example](skills/run-bot-reviews/references/bot-reviews-config.md) |
| `manage-release` | A release file for each repository. [How to write one](skills/manage-release/references/release-override.md) |
| `coordinate-plan` | `MINIONS_TOKEN`, from **Settings → API Keys** in Minions. Without it, the skill can only use the page |

## Change them

The skills are the same text for Claude Code, Codex, and Antigravity. What differs is in [host.md](references/host.md), the
settings at the top of some skills, and this page. If you edit a skill, edit it in all three folders.
