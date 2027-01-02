# minions user guide

> [!WARNING]
> **Do not expose minions to the Internet.** Anyone signed in to minions gets
> live terminals on this machine through tmux and can run any command as the
> user running the Phoenix server. minions requires signing in (with Ash
> Authentication, which you can configure), but you decide whether that is
> protection enough. The server only accepts connections from this computer
> (`127.0.0.1` in `config/runtime.exs`). Keep it that way: don't bind it to
> another address, and don't put it behind a proxy or tunnel that reaches the
> Internet.

## Contents

- [Use case](#use-case)
- [Integrations](#integrations)
- [Overview](#overview)
  - [A quick tour](#a-quick-tour)
- [Requirements](#requirements)
- [Getting started](#getting-started)
- [Settings](#settings)
  - [Harnesses](#harnesses)
  - [Models](#models)
  - [Session prompt](#session-prompt)
  - [Terminal](#terminal)
- [Ticket systems](#ticket-systems)
- [Linear](#linear)
- [Skills](#skills)
  - [The bundled skills](#the-bundled-skills)
  - [What each bundled skill does](#what-each-bundled-skill-does)
- [Harness usage](#harness-usage)
- [How minions uses tmux](#how-minions-uses-tmux)
  - [The session panel](#the-session-panel)
  - [Plans in the session header](#plans-in-the-session-header)
- [GitHub identities](#github-identities)
- [Pull Request Assessments](#pull-request-assessments)
- [Documents](#documents)
  - [Links](#links)
- [Plans](#plans)
  - [Configuring a plan](#configuring-a-plan)
  - [Reading the queue](#reading-the-queue)
- [Idle sign-out](#idle-sign-out)
- [All sessions for a checkout](#all-sessions-for-a-checkout)
- [Inbox](#inbox)
  - [Where alerts are set up](#where-alerts-are-set-up)
  - [Turning it on](#turning-it-on)
  - [Approving the hooks](#approving-the-hooks)
  - [What it covers](#what-it-covers)
  - [Turning it off](#turning-it-off)
  - [How events travel](#how-events-travel)
  - [Purging old items](#purging-old-items)
- [Reminders](#reminders)
- [Scrolling through tables](#scrolling-through-tables)
- [Refresh intervals](#refresh-intervals)
- [Typical workflow](#typical-workflow)
- [Usage tips](#usage-tips)
- [Architecture](#architecture)
  - [PostgreSQL](#postgresql)
  - [The BEAM](#the-beam)
  - [Elixir](#elixir)
  - [Phoenix](#phoenix)
  - [Ash Framework](#ash-framework)
  - [React](#react)
- [Security recommendations](#security-recommendations)
- [Known issues and caveats](#known-issues-and-caveats)
- [More detail](#more-detail)

## Use case

minions is a local web server-based React
application that tracks the progress of coding agents (and you)
from start to finish, including issues, checkouts,
branches, terminal sessions, and pull requests.
It launches configurable shell and agent tmux
sessions (Claude Code, Codex and Antigravity)
that you control via the browser.

If you work on multiple tickets at a time, whether
as an individual or with coding agents, minions
was made for you.

A single instance of minions is intended to
orchestrate work on a single machine, which
is probably your laptop. Some settings are
user-specific, such as Linear credentials,
but those are rare. Every user shares
the same tickets, pull request links, clone
checkouts, and so on. Your minions instance will
probably consist of one administrator and one
regular user.

To read about why minions exists and where it is headed, see
[Teaching Codex to run my development workflow](https://terrislinenbach.medium.com/teaching-codex-to-run-my-development-workflow-48bf26412963).

## Integrations

minions reads the directories you add on the **Directories** page, on your local
filesystem. It never edits or deletes your files, but it does change checkouts
in two ways, both only when you ask: it can clone a repository, and
**Prepare branch** on a work item fetches `main`, fast-forwards it, and switches
to a new branch named after the ticket. It won't prepare a checkout that has
uncommitted changes.

When you [drop a file from Finder on a terminal](#how-minions-uses-tmux),
minions saves a copy in a private `minions-drops` folder in the system's
temporary folder, and deletes copies older than a day. Those are the only files
it deletes.

Outside your checkouts, minions changes one thing, and only when you ask.
**Connect to the inbox** on Antigravity's row in **Settings → Harnesses**
adds a `minions-inbox` entry to `~/.gemini/config/hooks.json`, because
Antigravity reads hooks only from its configuration. **Disconnect** removes
that entry and leaves the rest of the file alone. Claude Code and Codex get
their inbox hooks on the command line instead, so minions never writes to
their configuration.

minions runs the `git` and `gh` CLIs. Configure them yourself, including
credentials and access control; minions has no settings for them.

Beyond the local filesystem and its own Postgres database, minions only reads.
It never commits, pushes or merges pull requests, and it never changes ticket
statuses. That is left to you and your agents.

minions prefers separate clones to Git worktrees: it creates clones, never
worktrees, though it lists any worktrees it finds. It supports Linear, Jira Cloud and GitHub Issues.

minions works with three coding agents, which it calls harnesses: Claude
Code (`claude`), Codex (`codex`) and Antigravity (`agy`). Use any of them,
in any combination. minions runs their CLIs because it tracks their tmux
sessions, and it assumes each one is installed and already set up with
your credentials, skills, plugins, MCP servers and so on. minions works
with your agent setup rather than replacing it.

**Harness** in the **New session** menu starts a plain agent session; its
launch form has a row of **Harness** buttons, one for each enabled harness whose
CLI is installed. When none is, the menu item is greyed out, with a note
saying what to install. After installing a harness, restart minions.
The model and reasoning effort you start with are saved for that harness, for
everyone. Skills and pull request assessments without their own saved settings
use them too.

**Settings → Harnesses** turns each harness on or off and sets how minions
starts it; see [Harnesses](#harnesses). Each row there also shows how much of
your plan is left in the current cycle; see [Harness usage](#harness-usage).

Antigravity is the newest harness. Its questions and finished turns reach the inbox once you
connect it; see [Inbox](#inbox). It always runs
fullscreen, and it has no default model: pick one the first time you start
it, from the models `agy models` lists. The first time it runs in a
checkout, it asks whether to trust that folder, even in YOLO mode; answer in
its terminal.

minions has its own tabbed terminal. It works well with zsh and your shell
config, including aliases and functions, and supports the mouse, copy and
paste, and tmux's scrollback.

You can still use your own terminal program instead, but you'll give up some of
what makes minions productive. Tracking sessions matters a lot once you have
five or more agents working at different speeds on different projects.

minions won't replace Warp or Herdr, but it may offer ideas for improving the
experience of tools in this genre, at least until AI takes over completely.

Integrations will grow over time; so far they cover what the authors needed.
PRs are welcome.

## Overview

![The Workspace page: quick filters, filters, and checkouts with their notes, tickets, workflow status and recommended next step](images/workspace.webp)

The sidebar has a page for each kind of thing minions tracks:

- **Documents** holds shared rich-text notes. See [Documents](#documents).
- **Plans** keeps ordered lists of the work for a release or a sprint. See
  [Plans](#plans).
- **Directories** lists the folders minions may use. Add the folders that
  contain your checkouts here, and choose which ones to scan.
- **Checkouts** finds GitHub checkouts and worktrees under the folders you
  choose to scan in Directories.
- **Pull Requests** lists the pull requests found for your checkouts.
- **Tickets** searches your enabled ticket systems and keeps a local snapshot of
  the tickets you track.
- **Workspace** lists your checkouts with their reserved ticket, workflow status,
  recommended next step, Git state, pull request, CI checks, approvals and PR
  assessment, as a table or as cards.
- **Sessions** shows every tmux session on the machine, including ones minions
  didn't start, and lets you stop sessions and remove stopped ones. Your open
  sessions are also listed beneath it in the sidebar.

Drag the sidebar's right edge to make it wider or narrower; the session names
beneath **Sessions** show as much as fits. Double-click the edge, or press the
reset button beside the logo, to go back to the default width. With the keyboard, focus the edge and use the arrow keys, **Home**
or **End**. Your browser remembers the width.

The top bar has the [inbox](#inbox), your [reminders](#reminders),
[Settings](#settings) (the gear), this guide (**?**) and your account menu.
Every page except Documents, Plans and Settings also has a refresh button there.

### A quick tour

**Workspace** opens as a table; the two buttons above it switch between the table
and cards. A card puts one checkout's ticket, branch, pull request, checks,
approvals and PR assessment together. The buttons at the very top are quick
filters: **Awaiting testing**, **Need tool approval** and **In development**.
The row of checkout names below the filters jumps to that checkout.

![A Workspace card: ticket, actions, notes, workflow status, next step, branch, pull request, checks and PR assessment](images/workspace-cards.webp)

**Tickets → Tracked** shows the tickets you track, and **Find** searches
for more. The eye opens a ticket's description; rest the pointer on it for two
seconds to preview the description without opening it. The same eye sits beside
tickets in Workspace, Checkouts and Pull Requests. Change a work item's status
in the **Workflow status** column; **Status** is the ticket system's own status.

![The Tickets page: tracked tickets with their actions, title, description, checkout, notes and pull request](images/tickets.webp)

![A ticket's description, opened from the Tickets page](images/ticket-description.webp)

**Directories → Active** lists the folders minions may use. **New session** in a
directory's **Actions** column starts a shell, a harness or a skill in the folder
itself, which doesn't need a Git repository. Use it for skills that don't work
on a checkout. If the folder has no `.git`, the menu leaves out skills that
require a Git repository, a pull request or a ticket. **+ Add** adds a folder.
minions looks for repositories in it only if you tick **Scan for repositories**,
so you can add a broad folder, such as your home folder, without searching it. **Start scan** scans the ticked
directories now, skipping folders it can't read, and lists the repositories it
finds in Checkouts. **Remove** (the trash can) stops new sessions in a directory and the
checkouts beneath it; nothing is deleted. Type in the **Name** filter to list only
directories with that text anywhere in their path.

**Checkouts** lists every checkout found under your directories, with its
folder, notes, tickets, Git state and workflow status. **+ Add** registers a
folder the scan didn't find, and **Clone repository** makes a new checkout.
**Remove** (the trash can) hides a checkout you no longer use, once it's unreserved, after
asking you to confirm. Its files and history are kept, and **Restore** on **Directories → Removed** brings it
back.

![The Checkouts page: checkouts with their directory, notes, tickets, Git status and workflow status](images/checkouts.webp)

**Pull Requests** lists the pull requests found for your checkouts.

![The Pull Requests page: each PR with its title, tickets, checkout, notes, branch and Git status](images/pull-requests.webp)

**Sessions** lists every tmux session on the machine, with its checkout, ticket
and what it's running. Click a row to open one of your running sessions. To see
only some harnesses' sessions, press their buttons under **Type**; **Shell**
there shows the shells opened from minions. tmux sessions started outside minions
are hidden while any of these is pressed.

![The Sessions page: tmux sessions with their checkout, name, ticket, pull request, branch, status and command](images/sessions.webp)

**Terminals** are where you work with agents. **New session** in a checkout's
**Actions** column starts a skill, a plain agent session or a shell, and opens it
in a panel with a tab for each of that checkout's sessions. Type in the terminal
to answer the agent or run commands; if it's view-only, select **Take control**
first. Closing the panel or the browser doesn't stop anything: the session keeps
running, and the checkout's numbered **Sessions** button or the sidebar takes you
back to it. **All sessions** also lists ended ones, so you can resume an agent's
conversation. See [The session panel](#the-session-panel) and
[How minions uses tmux](#how-minions-uses-tmux).

## Requirements

| Tool | Why |
| --- | --- |
| Elixir 1.17+ with Erlang/OTP | Runs the Phoenix server |
| Node.js | Builds the browser assets |
| PostgreSQL 16+ | Stores tickets, checkouts, sessions and history |
| Git and the GitHub CLI (`gh`), signed in | Discovers checkouts and reads pull requests |
| [tmux 3.6+](../README.md#installing-tmux) | Hosts agent sessions and browser terminals. Install it on the Phoenix server and check `tmux -V` before starting minions. |
| Claude Code, Codex or the Antigravity CLI (`agy`), signed in | The agents minions launches; one is enough |
| `make`, a C++17 compiler, and a `SHELL` environment variable | Compile the terminal helper (`erlexec`) from source by default during `mix setup` |
| A ticket system | Linear, Jira Cloud or GitHub Issues for live search |

## Getting started

1. **Create the database login.** Make a PostgreSQL login that owns the
   `minions_dev` and `minions_test` databases and requires password
   authentication (`scram-sha-256` in `pg_hba.conf`). minions connects to
   `localhost:5499` by default; set `MINIONS_PGPORT` to use another port.

2. **Save the database credentials.**

   ```sh
   cp config/database.secret.exs.example config/database.secret.exs
   chmod 600 config/database.secret.exs
   ```

   Put your username and password in that file. `MINIONS_PGUSER` and `MINIONS_PGPASSWORD`
   override it if set. Git ignores the file.

3. **Install and set up.**

   ```sh
   mix setup
   ```

   This fetches dependencies, creates and migrates the databases, and builds
   the assets.

4. **Create the administrator.**

   ```sh
   mix run priv/repo/seeds.exs
   ```

   This creates an `admin` account with a random password and prints it to the
   console:

   ```text
   Administrator created. Username: admin
   Password: <random password>
   Save this password now; it will never be displayed again.
   ```

   Copy the password into your password manager now. It's printed only this
   once, and only its hash is stored, so it can't be shown again. Running the
   seed again leaves the account and password unchanged.

5. **Sign in and create your own account.**

   ```sh
   mix phx.server
   ```

   1. Open [localhost:4107](http://localhost:4107) and sign in with username
      `admin` and the password from step 4.
   2. Open the account menu → **Manage users**.
   3. Add an account for yourself: a username, first and last name, an optional
      email, and a password of 12–72 bytes. Check **Administrator** if you'll
      manage settings and other users.
   4. Sign out, then sign in as the account you just made. Use it day to day,
      and keep `admin` for recovery. Add an account for everyone else who
      will use this installation the same way.

   There's no self-service sign-up or password reset. An administrator sets
   every password from **Manage users**, and changing a password signs that
   user out everywhere.

   **Keep it that way.** Every account can open terminals on this machine, so
   only an administrator should decide who gets one. Ash Authentication can turn
   on public registration (`registration_enabled?` in
   `lib/minions/accounts/user.ex`, `false` by default) or add sign-in methods
   such as magic links or OAuth that create accounts on first use. We recommend
   leaving those off, so nobody can create their own account.

6. **Connect your tools.**
   - In **Settings → Tickets**, [connect ticket systems](#ticket-systems).
   - **Settings → Git:** run **Check connection & sync**. minions uses your
     existing `gh` sign-in. To act as different GitHub accounts per repository
     or work item, see [GitHub identities](#github-identities).
   - **Directories**, in the sidebar: add the folders that contain your checkouts, ticking
     **Scan for repositories**, then **Start scan**.
   - **Settings → Skills:** a new installation has no skills. Import
     [the bundled ones](#the-bundled-skills), add your own, or import an export from
     another installation. See [Skills](#skills).

7. **Back up the encryption key.** Saved Linear and Jira secrets and agent access tokens are
   encrypted with a key in `.local/vault.key`. Keep a copy somewhere safe; without it
   they can't be read.

## Settings

Open Settings with the gear in the top bar. Each tab has its own address, such
as `/settings/pr-assessment`, so you can bookmark it or share a link to it.

| Tab | What it holds |
| --- | --- |
| API Keys | Your [agent access tokens](#letting-a-coordinator-read-a-plan), which let a skill or your own script use the minions JSON API |
| Checkouts | [Refresh intervals](#refresh-intervals) for Git state and scans. The folders to scan are on the **Directories** page |
| General | Your **Minion animations** choice, on by default. Off, the sidebar logo animates only when clicked; the sign-in page's always animates |
| Git | The `gh` connection, the [account each repository uses](#github-identities), and the pull request refresh interval |
| Harnesses | [Each agent CLI](#harnesses), its [usage](#harness-usage), and how often usage is checked |
| Inbox | How long [inbox items are kept](#purging-old-items) |
| Models | [The models offered](#models) for each harness |
| PR Assessments | The harness, model, effort and prompt [Assess PR](#pull-request-assessments) uses |
| Prompts | The [session prompt](#session-prompt) every agent receives |
| Sign-in | [Idle sign-out](#idle-sign-out): your own limit and the limits for everyone |
| Skills | The [skills](#skills) in the **New session** menu |
| Terminal | Your [terminal's font and cursor](#terminal) |
| Tickets | [Linear, Jira Cloud and GitHub Issues](#ticket-systems), and the ticket refresh interval |
| tmux | [Esc, scrollback and scrollbars](#how-minions-uses-tmux) |

Most settings apply to everyone using the installation. Yours alone are the
General and Terminal tabs, your agent access tokens in API Keys, your own idle
limit in Sign-in, and your Linear and Jira credentials. Only administrators can change the Sign-in limits for everyone,
the Linear OAuth app, which ticket systems are enabled, and the GitHub Issues
repositories.

Most forms take effect when you choose **Save**; **Revert** goes back to what
was last saved. Reordering harnesses and changing the model list take effect
right away.

### Harnesses

Each harness has a row in **Settings → Harnesses**:

- **↑** and **↓** set the order. The first is the one a new session starts on
  until you pick another.
- **Label** and **Color** are how the harness appears in minions, including the
  inbox.
- **Icon** marks the harness's sessions, plain or skill, in the
  [session tabs](#the-session-panel), the Sessions table and the sidebar. Claude
  Code, Codex and Antigravity start with their own logos; you can pick any of the
  built-in icons instead.
- **Program** is what minions runs, in case yours isn't on the `PATH` under its
  usual name. Saving checks again whether it's installed.
- **Usage command** is what minions types to read your
  [plan's usage](#harness-usage).
- **Enabled** turns the harness on or off.

Antigravity's row also has **Connect to the inbox**; see
[Where alerts are set up](#where-alerts-are-set-up).

### Models

**Settings → Models** lists the models offered for one harness at a time. Pick
an enabled harness under **Harness**, then add, remove or reorder its models;
the model menus elsewhere use the same order. A name can be anything the
harness's CLI accepts. Choosing **Other…** in a model menu and typing a new name
adds it to the end of this list.

This tab only sets which models are offered. The model a session uses is chosen
on its launch form, and the one for assessments in **Settings → PR Assessments**.

### Session prompt

**Settings → Prompts** holds the **Session prompt**: instructions, up to 10,000
characters, that every new harness session and skill receives first, before the
skill's own. Changes apply to sessions started afterward. Pull request
assessments don't use it; they have
[their own prompt](#pull-request-assessments).

### Terminal

**Settings → Terminal** sets the font family, font size, cursor shape and
whether the cursor blinks, for all your terminals. It doesn't affect other users.

## Ticket systems

Open **Settings → Tickets** to connect one or more sources.

- **Linear** uses your personal API key or OAuth. [Configure the workspace](#linear)
  to turn unqualified IDs such as `DEV-7` into links.
- **Jira Cloud** uses your site (for example `acme.atlassian.net`), Atlassian
  email and API token. Connect each site separately. Your encrypted token is
  private to your account. Disconnecting removes that token.
- **GitHub Issues** uses the repository's configured `gh` account or the active
  login. An administrator adds each `owner/repository`. Everyone on this
  installation can search those repositories. Pull requests stay in Git.

In **Tickets → Find**, choose the systems to search under
**System** and enter an ID or keywords. All enabled systems available to you are
selected initially. **Tracked** lists matches you already track, and **Live
results** lists what each system returns, with its own **Next results**. The
Team, Assignee, Cycle and Status filters apply only to Linear. Choose **Track**
to save a shared snapshot. Tracked tickets, including their descriptions, are
visible to everyone on this installation.

Use `acme/DEV-7` for Jira or `org/app#7` for GitHub when typing scoped
references into documents. These IDs also distinguish issues with the same
number in different systems. Administrators can disable a system to pause
searches and refreshes while keeping tracked tickets and their links.

The **Cycle** column of **Tickets → Tracked** shows a ticket's Linear cycle or
Jira sprint, linked to its ticket system. GitHub Issues has no cycles. A Jira
ticket tracked before minions read sprints shows its sprint after its next
refresh.

## Linear

minions reads Linear to search tickets and show their titles. It only asks for
read access and never changes anything in Linear. Each user connects their own
Linear account, in one of two ways.

**Personal API key (simplest).** In Linear, open **Settings → Security &
access**, create a personal API key with **Read** permission, then in minions
choose **Settings → Tickets → Use personal API key** and paste it. The key is
saved, encrypted, for your user only.

**OAuth.** An administrator registers an OAuth application once, and then each
user connects with a click:

1. In Linear, open **Settings → API → OAuth applications** and create an
   application.
2. Set its callback URL to `http://localhost:4107/integrations/linear/callback`.
   If you run minions on another port or scheme, change the URL to match; **OAuth app settings**
   in minions shows the exact URL.
3. In minions, choose **Settings → Tickets → OAuth app settings** and enter the
   application's client ID and client secret. Only administrators see this
   button. The values are stored encrypted and shared by every user of this
   installation.
4. Each user chooses **Connect with OAuth ↗** and approves read access in
   Linear. minions refreshes the token as needed.

If connecting fails, the server log records Linear's reason, such as a callback
URL that doesn't match the application or a wrong client secret, without the
secret itself.

**Workspace for ticket links.** Tickets minions has fetched from Linear carry
their own links. To also link ticket IDs that minions hasn't fetched, such as
`ENG-123` typed into a document, set your workspace:

1. Choose **Settings → Tickets → Workspace**.
2. Enter the workspace's slug, the `acme` in `https://linear.app/acme`. You can
   also paste any Linear URL from the workspace, and minions keeps just the slug.
3. Choose **Save workspace**.

The Linear card then shows **Workspace for ticket links: linear.app/acme**. The
setting is shared by everyone using this installation and takes effect right
away. Leave the field blank and save to clear it; without a workspace, such
ticket IDs stay plain text.

**Team filter.** In **Tickets → Find**, the **Team** filter narrows
Linear searches to the teams you choose, by ticket prefix (the `ENG` in
`ENG-123`). Changing it clears the Cycle and Status filters, since each team has
its own.

**Credentials and the vault key.** Saved API keys, OAuth tokens and the client
secret are encrypted with `.local/vault.key`. Back it up; without it, saved
Linear and Jira credentials can't be read and every user has to reconnect.

![Settings → Tickets: the refresh interval, Linear's connection and workspace, a Jira Cloud site, and a GitHub Issues repository](images/settings-linear.webp)

## Skills

A skill is a saved agent command or prompt with a launch form. A new
installation has none: choose **+ Add** in **Settings → Skills**, or use
**Import…** there to load a file another installation exported. An import asks
before it replaces skills you already have. [The bundled skills](#the-bundled-skills)
are a set to start from.

Each skill has:

- a **Name**, shown in the **New session** menu, and a **Key**, filled in from
  the name until you edit it, which matches the skill on import. The name
  is at the top of the editor; click it to rename the skill, then save;
- an optional **command** the agent runs, such as `my-skills:implement`. Claude
  Code and Antigravity receive it as `/command`, Codex as `$command`;
- the harnesses it runs on (**Runs on**); with none ticked, it runs on every
  harness that runs skills;
- a template, filled in from the launch form and the checkout, for example
  `{{ticket.identifier}}` or `{{pr.url|json}}`. With a command, it's the
  **Arguments template** and follows the command. Without one, it's the
  **Prompt template** and is the whole prompt. Antigravity gets the arguments on
  the first line and the instructions on the next;
- optional **launch-form fields**: text, pattern, integer, boolean, select,
  multiselect and plan. A select's options can be typed in, or loaded each time
  the form opens from the repository's releases, tags or branches. **Choose a
  plan** lists your active plans by name and gives the template the plan's ID;
- **requirements**, a Git repository, a pull request or a reserved ticket, and
  branches it refuses to run on. A folder without `.git` doesn't list a skill
  with any of the first three under **New session**. They're checked when the
  skill starts and again on a retry;
- **Agent access token**, for a skill that uses the
  [plan API](#letting-a-coordinator-read-a-plan). You choose one of your
  tokens from **Settings → API Keys** by name in the launch form. If you have none,
  the form says so when it opens. You can still start the skill;
- **sample prompts**, which the launch form's **+ Add** copies into Additional
  instructions.

Click anywhere in a skill's row to edit it. The editor has its own address,
`/settings/skills/` followed by the skill's ID, which you can bookmark or share.
**Enabled** hides or shows a skill in the **New session** menu, and
its place in the list is its place there: drag a row, or use **↑** and **↓**, to
move it. Clear the filter first; a filtered list can't be reordered. **Undo reorder** puts
the last skill you moved back where it was. **Duplicate**
(the two squares) adds a copy just below, named "Copy of" and the skill's name. The copy starts
disabled; check its **Enabled** box when it's ready. Check skills to **Export** or **Delete**
several at once.

![Settings → Skills: each skill's name, command and number of launch-form fields, with controls to enable, reorder and delete it](images/settings-skills.webp)

### The bundled skills

The repository's `harness` folder has a ready-made plugin, also named `minions`,
in three versions: `harness/claude` for Claude Code, `harness/codex` for Codex and
`harness/antigravity` for Antigravity. Its skills take a ticket from implementation
through review to release. They're optional, and minions works without them.

There are two parts to set up. The **plugin** teaches an agent the skills. The
**import** adds them to the **New session** menu, with their launch forms. Neither
does the other's job, so do both.

**1. Install the plugin** for each agent you use, from the root of your minions
checkout:

```sh
# Claude Code
claude plugin marketplace add "$PWD/harness"
claude plugin install minions@minions-plugins

# Codex
codex plugin marketplace add "$PWD/harness"
codex plugin add minions@minions-plugins

# Antigravity
agy plugin install "$PWD/harness/antigravity"
```

Sessions you start afterward can use the skills. To check, type `/minions:` in a
new Claude Code or Antigravity session, or `$minions:` in Codex, and look for them in the list.
Antigravity keeps its own copy of the plugin, so run its command again after you
update minions.

**2. Import the skills into minions:**

1. Open **Settings → Skills** and choose **Import…**.
2. Pick `harness/minions-skills.json` from your minions checkout. If you already
   have skills from this file, minions lists them and replaces only the ones you
   tick.
3. Delete the ones you don't want, or clear **Enabled** to keep them out of the
   menu.
4. If you didn't install the plugin for every agent, click each skill and, under
   **Runs on**, tick only the harnesses that have it.

The file adds **Create ticket**, **Implement ticket**, **Run bot reviews**,
**Merge branches**, **Create release candidate**, **Send release notes**,
**Coordinate plan**, **Review and fix** and **Manage release**, each with
"(minions)" after its name.

To add another skill, or build one yourself, choose **+ Add** and enter its
command and arguments template. These are the plugin's main commands:

| Command | What it does | Arguments template | Requires |
| --- | --- | --- | --- |
| `minions:implement-ticket` | Implements a ticket, adds design diagrams to it, then offers a local review | `{{ticket.identifier}}` | Git, ticket |
| `minions:review-and-fix` | Reviews your local changes and fixes the findings you pick, until you pick none. Never commits | | Git |
| `minions:review-pr` | Reviews a branch or pull request and checks every finding. Posts to GitHub only with `post` | `{{pr.url}}` | Git, pull request |
| `minions:run-bot-reviews` | Asks your team's review bots for reviews, then helps fix what they find | `{{pr.url}} reviewers: {{reviewers}} config: {{config}}` | Git, pull request |
| `minions:check-pr-feedback` | Lists review feedback you haven't answered yet | `{{pr.url}}` | Pull request |
| `minions:create-ticket` | Asks what's missing, then writes a Linear ticket | | |
| `minions:merge-main` | Merges `main` into branches, asking before each commit and push | `{{branch}}` | Git |
| `minions:merge-branches` | Merges branches into the current one. Never pushes | `{{branches}}` | Git |
| `minions:create-release-candidate` | Creates a release candidate branch from `main` and merges branches into it. Never pushes | `{{new_branch}} {{branches}}` | Git |
| `minions:manage-release` | Creates a release or deploys one, after you confirm the plan | `{{request}}` | Git |
| `minions:send-release-notes` | Sends you release notes for a list of Linear tickets as a Slack message | `{{release_name}} {{tickets}}` | |
| `minions:coordinate-plan` | Coordinates a plan: reads its queue and runs one approved step at a time | `{{plan}}` | |

`{{ticket.identifier}}`, `{{pr.url}}` and `{{branch}}` come from the checkout. For
any other name in the table, add a launch-form field with that name: **Choose a
plan** for `plan`, text for the rest. In **Request**, type what to do, such as
`create main` or `deploy beta v1.2.3`. In **Config**, type the path of your
bot reviews file, described below.

The plugin also has skills the others load for themselves: `review-changes`,
`check-change-size`, `check-standards`, `frontend-architecture-guide`, `api-design-guide`,
`testing-guide` and `ui-guide`. You can run them directly, but they don't need
adding here. `find-blind-spots` gives you a second look at whatever a session is
working on, so run it inside that session.

**3. Set up the ones that need it:**

- **`manage-release` has no release steps of its own.** You write them for each
  repository, in `~/.config/minions/release/<owner>/<repo>.md` for yourself or in
  `.minions/release.md` on the default branch for your team; yours wins. The file
  lists your commands, environments and checks, or names another skill to use
  instead. What gets deployed, such as one app or all of them, goes here too.
  Without a file, `manage-release` stops and offers to draft it. Start from
  `harness/claude/skills/manage-release/references/release-override.md`.
- **`run-bot-reviews` has no channels or people of its own.** You list them in a
  configuration file: which Slack channel each repository uses, and each person's
  GitHub login, Slack ID and bot. Copy the example in
  `harness/claude/skills/run-bot-reviews/references/bot-reviews-config.md` to
  `~/.config/minions/bot-reviews.md`, which is where the launch form looks unless
  you type another path in **Configuration file**. Keep it out of public
  repositories, since it names your colleagues.
- **`coordinate-plan`** claims items and records tests through the
  [plan API](#letting-a-coordinator-read-a-plan), so create a
  token in **Settings → API Keys** and tick **Agent access token**.
  Without one it only reads the screen.
- **Tools and connections:** most of them use Python 3 and `gh`, signed in. `implement-ticket`,
  `create-ticket` and `send-release-notes` need Linear connected to your agent, and
  `run-bot-reviews` and `send-release-notes` need Slack.

### What each bundled skill does

Start a skill from the **New session** menu, or type its command in an agent
session. The examples use Claude Code and Antigravity's `/minions:`; in Codex, type
`$minions:` instead. Parts in `[brackets]` are optional.

**Build**

#### create-ticket

`/minions:create-ticket [notes]`

Turns rough notes into a Linear ticket with a problem description, optional
solutions and acceptance criteria. It asks for what's missing, a few questions at
a time, and never fills a gap with a guess. If you ask for a draft, it waits for
your OK before creating the ticket.

#### implement-ticket

`/minions:implement-ticket ABC-123 [pr]`

Takes a ticket to working, checked code:

1. Asks whether to create a branch named after the ticket from the latest `main`.
   The checkout must be clean.
2. Reads the ticket, its comments and the code it affects, then says how big the
   job is and asks whether to design it first or just build.
3. Adds design diagrams to the ticket, without asking again.
4. Builds it with tests, and checks each acceptance criterion.
5. Offers to run `review-and-fix`.

It leaves the work uncommitted. With `pr`, it commits, asks before pushing, and
opens a draft pull request.

#### coordinate-plan

`/minions:coordinate-plan <plan> [ticket]`

Reads a [plan](#plans)'s queue and moves one ticket forward, one approved step at a time:
build, test, local review, bot reviews, second test, a person's review, then beta.
It starts each step as a session you can open and watch. It stops for you to test
after the build and again after the bots' reviews, and it always asks separately
before production. Until you tell it to act, it only reports the next step.

**Review**

#### review-and-fix

`/minions:review-and-fix [PR number]`

Reviews the work you haven't pushed, or the whole branch if there's none. Each
round, it checks every finding against the code, proposes fixes, and applies only
the ones you pick, with a test that proves each. It repeats until nothing is worth
fixing or you pick nothing. It never commits, pushes or posts. A pull request
number only confirms you're on the right branch.

#### review-pr

`/minions:review-pr [PR] [post] [force] [reviewers]`

Reviews a pull request, or the current branch without one, and writes one graded
report. Several reviewers look separately, then another agent checks what they
found. It doesn't edit code. For a pull request, the checkout must be at its
latest commit.

- `post` puts the report on GitHub. Without it, nothing is posted. It never
  approves a pull request.
- `force` reviews a change of more than 5,000 lines, which it otherwise refuses,
  or one that hasn't changed since your last review.
- Reviewers are chosen to suit the change. To choose them yourself, name any of
  `tests`, `errors`, `api`, `react`, `arch`, `ui`, `standards`, `types`, `comments`
  and `code`, or `all` for every one that applies. For example,
  `/minions:review-pr 42 tests api`.

Run it again after the author responds: it reads their replies first, and reviews
only what changed.

#### run-bot-reviews

`/minions:run-bot-reviews <PR> reviewers: <names> [config: <file>] [channel: <#name>]`

Asks your team's review bots for reviews in one Slack thread, reusing the pull
request's earlier thread if there is one, and waits for them
and CodeRabbit. It checks their findings, fixes the ones you pick, then stops for
you to test, commit and push. After that, it asks again only the bots whose
serious findings you fixed. When the bots are done, it drafts messages asking
people to review, and sends only those you approve.

Channels and people come from your configuration file. See step 3 of
[The bundled skills](#the-bundled-skills).

#### check-pr-feedback

`/minions:check-pr-feedback <PR>`

Lists the feedback on a pull request that you haven't dealt with, as open or
unclear. It changes nothing and needs no checkout. It checks whether you answered,
not whether your fix is right.

#### find-blind-spots

`/minions:find-blind-spots`

Gives the session's current task to a fresh agent, which looks for missed effects,
conflicting requirements, shaky assumptions and claims nobody checked. Run it
inside the session you want checked. It works for plans and writing as well as
code, and fixes nothing unless you ask.

**Merge and release**

#### merge-main

`/minions:merge-main <branch> [branch...]`

Merges the latest `main` into each branch in turn. It shows how it settled any
conflicts, then asks before each commit and again before each push.

#### merge-branches

`/minions:merge-branches <branch> [branch...] [--skip-confirmation]`

Merges branches into the one you're on, in the order you give. Every branch must
exist on `origin`, and you can't be on `main`. It asks before each commit unless
you add `--skip-confirmation`, and never pushes.

#### create-release-candidate

`/minions:create-release-candidate <new-branch> <branch> [branch...] [--skip-confirmation]`

Creates a branch from the latest `main` and merges the others into it. The new name
must be unused, and the checkout clean. It always confirms the list first;
`--skip-confirmation` skips only the question before each merge commit. It never
pushes.

#### manage-release

`/minions:manage-release create [ref] [version=X]`

`/minions:manage-release deploy <environment> <version>`

`/minions:manage-release create-and-deploy <environment> [ref]`

Creates or deploys a release with the steps in your release file. It shows the
exact version, commit, environment and command, waits for your yes, runs it once,
then checks the result. It never retries by itself, and `create-and-deploy` doesn't
work for production.

The launch form asks for an **Action**, an **Environment** and a **Branch or
version**. Environment names come from your release file, so use whatever yours are
called; the file also says which one is production. If a deploy is missing its
environment or version, the skill asks.

#### send-release-notes

`/minions:send-release-notes <release name> <ticket> [ticket...]`

Sends you a Slack message that lists each ticket with its title and pull requests,
ready to forward. It goes only to your own account.

**Used by the others**

The other skills load these when they need them. You can also run them yourself.

#### review-changes

`/minions:review-changes`

One blunt review of the whole change: whether it's needed, whether it works, and
whether it fits the codebase. It ends with a grade. `review-and-fix` and
`review-pr` both use it.

#### check-change-size

`/minions:check-change-size`

Counts the lines a person would have to review, leaving out lockfiles, generated
files and the like. It warns above 2,000 lines. Above 5,000 it says stop and
suggests how to split the change.

#### check-standards

`/minions:check-standards`

Compares new code with the repository's written rules and nearby code. It skips
anything a linter already enforces.

#### api-design-guide

`/minions:api-design-guide`

What to look for in HTTP APIs: contracts, access control, failures, lists, data
changes and migrations.

#### frontend-architecture-guide

`/minions:frontend-architecture-guide`

Where frontend state should live, how data should move, what effects are for, and
where to draw module boundaries.

#### testing-guide

`/minions:testing-guide`

What deserves a test, at which level, and how to write tests that fail for the
right reason.

#### ui-guide

`/minions:ui-guide`

Layout, keyboard and screen reader support, forms, states and wording for user
interfaces.

## Harness usage

Each harness's row in **Settings → Harnesses** has a **Usage** box: how much
of your plan is left in the current cycle and when it resets, such as a
weekly limit, credits, or a session's share. Every CLI reports this in its
own words and layout, so minions shows what the CLI showed rather than
turning it into numbers.

To check, minions starts the harness's CLI in a short-lived tmux session in
the minions directory, waits for its screen to settle, and types its usage
command. It keeps what the command added to the screen, then closes the
session. A check takes about ten seconds per harness and uses no tokens.

- **The usage command** is set on each row. It is `/usage`, except Codex,
  whose `/usage` is a menu and which shows its limits under `/status`. If a
  CLI moves its limits to another command, change it there.
- **Checks run every two hours** for each enabled, installed harness, while
  someone is using minions. Change the interval under **Usage checks** in
  **Settings → Harnesses**; it can be 5 minutes to a day. Each
  check starts every enabled harness, which is why the interval is longer than
  the others.
- **Check now** on a row reads that harness's usage right away, even when it
  is turned off.
- Under the box, minions shows when it last checked. **If a check fails**, the
  last usage stays in the box and the reason shows below it, often with what
  the CLI's screen showed, such as a sign-in or "trust this folder" prompt.
  Answer that prompt by running the CLI yourself in the minions directory.
- Usage is per installation, not per user: everyone sees the plan of the
  account the harness CLIs are signed in to on this machine.

## How minions uses tmux

Every agent session and browser terminal in minions is a
[tmux](https://github.com/tmux/tmux) session. tmux keeps the program running on
this machine; the browser only attaches to it.

**Its own tmux server.** minions runs a separate tmux server for each
installation, on a socket named `minions-` plus a short hash of the install
folder. To keep the same server after moving or re-cloning minions, set
`MINIONS_TMUX_SOCKET` to that name before starting it, for example
`MINIONS_TMUX_SOCKET=minions-1a2b3c4d5e6f`. If minions finds no server at that
name, it shows the sessions as ended but leaves them open, so restarting with
the right name brings them back. They are closed only after the machine
restarts, or when you select **Remove stopped sessions** on the Sessions page.
Your own tmux sessions and `~/.tmux.conf` aren't touched: minions starts its
server without any config file and sets only the options it needs.

**One session per agent run or terminal.** Starting a skill, a plain agent
session or a **Shell** from the **New session** menu creates a tmux session in
that checkout's folder. The session gets:

- your [GitHub identity](#github-identities) for that checkout, as `GH_TOKEN`;
- a clean environment, without variables that belong to whatever started the
  minions server (such as another agent session's), so each agent
  finds its own tools;
- `TERM=xterm-256color`.

When an agent exits, its tab stays open so you can read the last output, with a
bar that says it exited. **Resume** continues the conversation in the same tab,
keeping the scrollback; when it can't, the bar says why. **Close** removes the
tab. Status in minions comes from tmux, not from the agent saying it finished.

**Sessions outlive the browser.** Closing the panel, reloading the page or
restarting the minions server only detaches you. The agent keeps working, and
reopening the checkout reattaches to the same session. Restarting the machine
ends tmux and every session in it; minions marks those sessions interrupted.

**Adding a ticket from a session.** The **+** beside the ticket in a session
panel's header reserves the checkout for a ticket when nothing is reserved
there, or adds another ticket to the reserved work item when one is.

**Attaching from your own terminal.** The information icon in a session panel's
header shows the tmux session's name and its server's socket, and the button
beside it copies both. Use them to attach:

```sh
tmux -S /tmp/tmux-501/minions-1a2b3c4d5e6f attach-session -t <session>
```

This is handy for long output or your own key bindings. Avoid typing in two
places at once: the browser and your terminal send input to the same session.

**Who can do what.**

- In the browser, you can attach only to sessions you started. One browser holds
  control at a time; use **Take control** to type.
- **Sessions** lists every tmux session on the machine, including ones minions
  didn't start and other users' ones it can read, and can stop them. Servers it
  can't read because of file permissions are listed as unavailable rather than
  hidden.
- **Stop session** kills the tmux session and frees the checkout. Files in the
  checkout are kept.

**Settings → tmux** applies to everyone using this installation:

| Setting | Default | What it does |
| --- | --- | --- |
| Unambiguous Esc key | On | Esc reaches programs immediately, and Esc then a key isn't read as Alt+key |
| Escape time | 10 ms | How long tmux waits after Esc when the setting above is off |
| Scrollback buffer | 20,000 lines | History kept per session; applies to sessions started after saving |
| Scrollbars | On | A scrollbar beside each pane |

Open terminals pick up changes the next time they attach.

**Scrollback and fullscreen.** An agent can run inline or fullscreen (see
**Fullscreen** on the launch form). Inline, its output flows into tmux's
scrollback, so the terminal's history menu and text selection work. Fullscreen,
the agent draws the whole screen and handles the mouse itself, so you can click
its menus, and you scroll inside the agent instead.

**Selecting text.** Drag to select, double-click for a word or triple-click for
a line; no modifier key is needed. Shift-click extends a selection in the
scrollback. Copy it with ⌘C on a Mac, or Ctrl+Shift+C elsewhere.

**Links.** Click a web address to open it in a new tab. Point at a link to see
where it goes; **Copy link** or **Copy path** in the card that appears copies the
whole address or path, even when it wraps or hides behind other text. Dragging
across a link still selects its text. Fullscreen Claude Code has a tooltip of its
own for links; minions' card replaces it.

**Opening Markdown and JSON files.** Click a full path
ending in `.md` or `.json`, such as `/Users/you/notes.md`, to read the file in a
new tab. JSON is shown indented, whatever its layout on disk. Paths that wrap
onto the next line work too, but paths with spaces don't.

**Right-click** opens the browser's menu when text is selected, so you can choose
Copy. With nothing selected, tmux
handles the click: programs that use the mouse get it, otherwise tmux opens its
pane menu (hold the button, move to an item, release). Alt+right-click always
opens the menu. It offers split, zoom, float, copy line and more; **Kill** and
**Respawn** act immediately, without asking.

**Searching scrollback.** After scrolling up, **Ctrl-R** searches up and
**Ctrl-S** searches down (**?** and **/** with vi keys). The search prompt sits
on the bottom line, and you can still drag to select and copy text while it's
open. **Enter** keeps the match; **Esc** closes the prompt.

**Going to a line.** After scrolling up, press **g** (**:** with vi keys), type a
line number and press **Enter**. Lines count back from the latest output, like
the `[120/477]` marker in the upper-right corner: 120 is 120 lines up. **Esc**
closes the prompt and keeps your place.

**Leaving scrollback.** With no prompt open, **Enter**, **Esc** or **q** returns
to live output, as does **Jump to bottom**.

**Dropping files** on a terminal you control pastes their paths at the prompt,
quoted for the shell, instead of the browser opening them. A dashed outline
shows where to drop.

- From an app that shares file locations, such as VS Code's file explorer, you
  get each file's real path.
- From Finder, browsers hide where the file lives, so minions saves a copy and
  pastes the copy's path. The status bar says so. This suits screenshots and
  logs for the agent to read; to point the agent at a file in your project,
  select it in Finder and press ⌥⌘C to copy its real path, then paste that.
  Copies older than a day are deleted, checked when minions starts and every
  hour.
- A folder dropped from Finder can't be copied, so nothing is pasted; use ⌥⌘C.
- On a view-only terminal, take control first.

### The session panel

Opening a session shows a panel with a tab for each of the checkout's sessions.
The top bar names the checkout and the active tab, such as
**Sessions · dp2 · Codex**, with the harness's logo, or a terminal icon for a
shell, before the tab's name.

- **+** at the left of the tabs opens the **New session** menu.
- **Tabs** can be renamed and given a color. To rename the selected tab, click
  its name and type: Enter or clicking elsewhere saves it, and Esc keeps the old
  name. Drag tabs, or press Alt+← and
  Alt+→, to change their order, which is kept in your browser. The power button on a
  tab stops its session after asking; an agent that has already exited closes
  without asking.
- **Harness logos** lead the agents' tabs, so you can tell a Claude Code, Codex or
  Antigravity session at a glance, whatever it's named or colored. They also lead
  the session's name in the Sessions table, the sidebar and the sidebar's session
  cards, and the harness names in the Sessions page's **Type** filter, the
  launch form and a skill's **Runs on** list. Shell tabs have none. To use another icon for a harness, choose it under
  **Icon** in [**Settings → Harnesses**](#harnesses).
- **The header** has the checkout's tickets, branch, pull request, workflow status
  and notes, and the **Sessions** and **All sessions** buttons.
- **The header can show a plan instead** when the session was started for one or
  its ticket is in one. See
  [Plans in the session header](#plans-in-the-session-header).
- **The icons for Terminal and Terminal help** switch what the panel shows.
  Terminal help lists the keyboard shortcuts and explains copying. The gear
  between them opens **Settings → Terminal**; Back returns to the session. A warning icon appears there when a session has an error.
- **The toolbar above the terminal** takes or releases control, copies output,
  opens a history snapshot to select from (**Select text**) or a plain-text one
  (**Text view**), clears the scrollback, and changes the font. Font changes
  apply to that terminal only until you save them.

**A pulsing line in a tab means new output.** The icon, which looks like a
heartbeat on an EEG graph, appears after the tab's name while its terminal is
printing:

<img src="images/session-tab-output.webp" width="119" alt="A session tab named Fleet Planet with the new output icon, a jagged heartbeat line, after its name">

It goes away a few seconds after the output stops, so a tab without it may still
have output you haven't read. The selected tab never shows it, since its output is
already on screen. A yellow dot in the same place means the session has
an unread [inbox](#inbox) item of any kind, or a tool approval that is still open
even if you've read it; hover over it to see which. Selecting a tab,
clicking the one already selected, or opening the session from the sidebar marks
its inbox item read; the item stays in the inbox until you dismiss it or the
agent moves on. If your system is set to reduce motion, the output icon stays
still.

### Plans in the session header

A session's header can show a [plan](#plans) in place of the ticket, branch, pull
request and workflow status. A session gets its plans in two ways:

- **It was started for a plan.** Any skill with a field that lists your plans
  counts, such as `coordinate-plan`. The header shows that plan from the start.
- **Its ticket is in a plan.** This covers agent and shell sessions in a checkout
  reserved for the ticket, and any ticket added to the same work item. The header
  keeps showing the ticket until you choose a plan.

Several plans can hold the same ticket, so a list next to the checkout's name lets
you choose which one the header shows. It offers the plan the session was started
for and every active plan with the ticket. **No plan** goes back to the ticket,
branch and pull request. The list isn't there when there's nothing to choose: the
ticket is in no active plan, or only in the one the session was started for.

While the header shows a plan:

- **The plan's name**, or the clipboard icon when the list already shows the name,
  opens the plan's page.
- **The count**, such as **3 of 7 done**, opens a list of the plan's tickets, each
  with its checkout, its status and the newest other session open in that checkout.
  This session's own ticket, branch, pull request and workflow status are at the
  bottom.

Your choice is kept in your browser for each session. It changes only what the
header shows: the agent isn't told about it, and neither the plan nor the ticket
changes. If the chosen plan is marked inactive or no longer has the ticket, the
header goes back to what it showed at first.

## GitHub identities

If you're signed in to more than one GitHub account in `gh` (for example a
personal account and a bot or work account), minions can act as a different one
for each repository or work item, without switching the account the rest of your
machine uses.

**Choosing the account**

1. Sign each account in to `gh` with `gh auth login`. minions only offers
   accounts `gh` is signed in to on github.com.
2. **Settings → Git → Repository identities** sets the account for each
   repository. Left blank, the repository uses `gh`'s active account.
3. A work item can override its repository. Choose **History** on the row of its
   checkout, ticket or pull request, then pick a **GitHub identity** on the work
   item's card, next to **Choose PR**. Left on **Repository default**, it uses
   its repository's account.

The account that applies is the work item's own, then its repository's, then
`gh`'s active account. A checkout follows the work item reserved in it, or its
repository when nothing is reserved.

![Settings → Git: the gh account each repository uses](images/settings-github.webp)

**What happens when a skill or agent runs**

When minions starts an agent session, a skill, or a browser terminal, it asks
`gh` for that account's token (`gh auth token --user <login>`) and passes it into
that one tmux session only:

- `GH_TOKEN` makes every `gh` command in the session act as that account,
  including `gh` run by the agent and by its skills.
- Git is pointed at `gh` for HTTPS credentials in the same session, and other
  credential helpers (such as Git Credential Manager) are turned off there, so
  `git fetch`, `pull` and `push` over HTTPS also use that account.
- minions' own GitHub work (syncing pull requests and approvals, and
  [pull request assessments](#pull-request-assessments)) uses the same rule.

Nothing changes globally. `gh auth switch` is never run, so two sessions can act
as different accounts at the same time, and your own terminals outside minions
keep `gh`'s active account.

**Limits to know**

- **SSH remotes ignore this.** Git over SSH authenticates with your SSH keys,
  whichever GitHub account is chosen. Use HTTPS remotes if identity matters.
- **The token is readable in the session.** Anything running in that terminal,
  including the agent, can read `GH_TOKEN`. Choose an account whose access you're
  comfortable giving the agent.
- **A changed choice applies to new sessions.** A session that's already running
  keeps the token it started with; stop it and start again to switch.
- **The account must stay signed in to `gh`.** If `gh` can't produce its token,
  the session doesn't start and minions tells you to run `gh auth login` for it.

## Pull Request Assessments

**Assess PR**, the refresh icon in the **PR assessment** column, asks an agent to
account for every piece of review feedback on a checkout's pull request and say
whether anything still needs your attention. The icon spins while it runs.

1. minions reads the PR through `gh`, as the checkout's
   [GitHub identity](#github-identities): the PR itself, its reviews, inline and
   discussion comments, and commits. It refuses to continue with partial evidence,
   for example if someone pushes while it's reading.
2. It also reads the PR's checks and merge conflicts directly, without the agent.
3. The harness chosen in **Settings → PR Assessments** reads that snapshot with
   read-only access, using the model and effort chosen there; each harness keeps
   its own. Changes apply to new assessments. Any harness can run assessments.
   Antigravity has no default model, so choose one along with it. The harness
   judges the snapshot using the **Prompt** there, then returns a report, whether
   anything is outstanding, and who reviewed.

   Without YOLO, Claude Code may only read files, Codex runs in a read-only
   sandbox, and Antigravity runs in plan mode, which reads files but denies
   edits and commands. Each assessment runs in a temporary folder minions
   creates and deletes. Antigravity keeps each assessment in its saved
   conversations (about 0.5 MB each); `agy conversations clean --older-than 7d`
   removes old ones.

**Reading the result.** The **PR assessment** column in Workspace shows the
outcome. Click the eye next to the refresh icon to open the full report, where the
copy icon copies the text.

| Status | Meaning |
| --- | --- |
| Not checked | The PR has never been assessed |
| Checking… | An assessment is running |
| Needs attention | Something is still outstanding |
| All accounted for | Every piece of feedback is accounted for |
| Re-evaluation recommended | Everything was accounted for, but GitHub still shows changes requested; click the refresh icon (**Reassess PR**) |
| Out of date | The PR has new commits since the assessment, or the checkout now has a different PR |
| Recheck needed | The last report didn't say whether anything is outstanding |
| Check failed | The assessment didn't finish; its output says why |

**Assessments also run on their own.** Every 15 minutes, while someone is using
minions, it looks at the open PRs of reserved checkouts. It assesses any that
were never assessed, and any whose last assessment is over an hour old and has
since had new commits, a new review or a new comment. These use the same harness
and model as **Assess PR**, and count toward the same plan.

Nothing needs installing: no skill, plugin or script. The evidence collection is
built in, and the judging rules are the **Prompt** in
**Settings → PR Assessments**. It ships with a default that explains what counts
as accounted for, uncertain or outstanding, how to write the report, and who counts
as a reviewer. Edit it to suit your team; **Restore default** brings back the
built-in text (from `priv/prompts/pr-assessment.md`). Changes apply to checks
started afterward; a queued check keeps the prompt it started with.

minions adds the evidence location, the output format and the safety rules
itself, so editing the prompt can't remove them. The check never posts comments
or changes the workflow status, and the PR's text is treated as evidence, never
as instructions.

## Documents

**Documents** holds rich-text notes and plans shared by everyone who signs in to
this installation (see [Known issues and caveats](#known-issues-and-caveats)).

The page lists every document with its type, when it was created and when its
text or title was last modified, newest created first. To find one, type part of
its name in the **Title** filter, or choose **Note** or **Plan** under **Type**.
Choose the **Title**, **Type**, **Created** or **Modified** heading to sort by
it, and Shift-click another to sort by several.

Click anywhere in a document's row to open it on its own page. **← All
documents** returns to the list. Each document has its own address,
`/documents/<id>`, so you can bookmark or share it.

- **+ Add** starts a **Note** or a **Plan**. This kind of plan is a document you
  write; for an ordered list of tickets, see [Plans](#plans). To switch a
  document's type later, click the type beside its title.
- **Full page**, left of the title, gives the editor and history the whole window; Esc leaves it.
- The editor supports headings, bold, italic, underline, strikethrough,
  numbered, bulleted and check lists, quotes, code blocks, links, images and
  horizontal lines. Type `---` at the start of a plain line to draw a
  horizontal line; in a list, heading, quote or code block the dashes stay.
- **Images**: paste or drag one in, or choose the image button in the toolbar.
  PNG, JPEG, GIF and WebP up to 5 MB are stored in the database with the
  document, so they stay in its earlier versions and in copies, and only
  signed-in users can see them. Pasting a page with images from another site
  leaves those images out and says how many; save each image and add it
  instead.
- **Removing an image** from the text keeps it for earlier versions that show
  it; once no version uses it, it's deleted an hour or more later. To delete
  one at once and everywhere, click it and choose **Delete image permanently**;
  earlier versions then show "Image deleted" in its place.
- **Saving is automatic.** Edits save a second after you stop typing, and at
  least every 3 seconds while you keep typing. The status beside the
  buttons shows whether anything is unsaved. Closing or reloading the page
  before the last edits save asks first, and if they can't be saved when you
  leave the document, you choose whether to stay or discard them.
- **History** lists earlier versions, 20 to a page. A version takes the saves
  made in its first 30 seconds; later saves start a new one. **Save** saves any
  unsaved edits and keeps the text as it is now as a version, so your next
  edits start a new one; use it to mark a good state before a big change. It's
  off until you edit again. Open a version to read it, and choose **Restore
  this version** to make a copy of it the current one.
- **Show** above the history list keeps it short without deleting anything:
  **At most 2 per hour**, for example, shows the last version from each half
  hour of your local time, plus the first version. **From** and **To** limit
  the list to the days between them; either can be left empty. **Show all**
  clears both.
- **Renaming** a document that has history asks first, because earlier versions
  keep the old title. Choose **Make a copy instead** to leave the original
  alone. **Duplicate** (the two squares) copies the current text into a new document with its own
  history.
- **When someone else edits the same document**, their saves appear in your
  editor as they're made, merged with what you haven't saved yet. Where you both
  changed the same text, yours is kept. If the changes can't be merged, minions
  says so and asks you to reload the document.
- **Deleting**, with the trash button, removes a document and its whole history
  for everyone. It asks first and can't be undone.

### Links

- **Web addresses** you paste or type become links. A typed address is linked
  once the cursor leaves it.
- **Issue URLs pasted as plain text** get a shorter label. Linear and Jira
  Cloud show the issue key (such as `PROJ-1234`). GitHub Issues shows
  `owner/repo#1234`. The link keeps the full original address. Jira and GitHub
  issue links work without an integration. Pasting a link doesn't import the
  issue or add it to search.
- **Bare ticket IDs** such as `PROJ-1234` still link to the configured Linear
  workspace. Paste the full URL for another workspace or ticket system.
- **Hover over a ticket in your configured Linear workspace or a GitHub
  pull request** to see its title, for example
  `PROJ-1234: Fix the login timeout` or `webapp#5442: Remove deprecated
  options`. This works whether you typed, pasted or linked them by hand.
  Titles come from tickets and pull requests minions already tracks,
  and otherwise from Linear (with your Linear
  connection) and GitHub (through `gh`, as the repository's
  [GitHub identity](#github-identities) when minions knows the repository).
  Links whose title can't be read show no hover text.
- **Links to files on this machine**, such as `file:///Users/you/notes.pdf`, work
  too, but browsers won't open one from a web page. Clicking it copies the
  address and tells you to paste it into the address bar.
- **Links to Markdown and JSON files** open in a new tab in minions' own
  read-only viewer. A full path, such as `/Users/you/notes.md`, becomes a link by
  itself, as does its `file:///` address; paths with spaces don't. The file must
  be UTF-8 and at most 2 MB for
  Markdown or 50 MB for JSON. Links from a Markdown file to another Markdown or
  JSON file open in the viewer as well. **Full page**, left of the file's name,
  gives it the whole window; Esc leaves it.

## Plans

**Plans** keeps ordered lists of plan items, usually the work for a release
or a sprint. A plan item is a ticket's change in one repository, made in one
checkout: a ticket that changes several repositories has one item per
repository, each with its own checkout and status.

The page lists every plan with its status, cycles, tickets and when it was
created, active plans first and newest first. Choose the **Plan**, **Status** or
**Created** heading to sort by it, and Shift-click another to sort by several.
A cycle's name and its ↗ open it in Linear, or open the sprint's
issues in Jira; a cycle minions can't find there stays plain text. To find one, type part of its name in the **Name** filter, or
choose **Active** or **Inactive** under **Status**. The four boxes above the
list count work in development, work in review, reserved checkouts and
checkouts with an approved pull request across all of minions, not just the
plans listed.

Click anywhere in a plan's row to open it on its own page, with **Queue**, **Tickets** and
**Cycles** tabs. To add a ticket, choose **+** with the ticket icon in the plan's
row: it opens the plan with the **Add tickets** window showing. **← All plans** returns to the list. Each plan has its own
address, `/plans/<id>`, so you can bookmark or share it; add `/tickets` or
`/cycles` to open it on that tab. To rename a plan, click its name at the top of
its page and type: Enter or clicking elsewhere saves it, and Esc puts the old
name back.

### Configuring a plan

1. **Create it.** Choose **+ Add** above the list of plans, name the plan,
   optionally choose its cycles (next step), and choose **Create plan**. minions
   opens the new plan.
2. **Choose its Linear cycles.** This is optional. A plan with cycles shows
   which of their tickets it leaves out, and can limit its ticket search to
   them. Each Linear team numbers its cycles separately, so cycles are listed
   by team, and a plan can hold up to 20, from any teams. Type a team key,
   such as `GROW`, or a cycle name to filter the list, and tick each cycle you
   want. The list comes from Linear and from the cycles of tickets minions
   tracks. If nothing matches, you can use the name you typed, written
   *Team · Cycle*, for example `PROJ · Cycle 42`. To change the cycles later,
   open the plan's **Cycles** tab, tick or clear cycles and choose **Save**. An
   edit in progress on the **Tickets** tab isn't disturbed.
3. **Choose its tickets.** Open the plan's **Tickets** tab and choose **+**
   with the ticket icon, above or below the items. Search by ticket ID or keywords, choose the same button
   next to each ticket you want, then choose **Done**. A ticket minions doesn't track yet is
   tracked when you add it, and one you archived in minions shows **Unarchive
   and add**. **Linear only ·** *cycle* limits the Linear search to the plan's
   cycles, and lists all their tickets, 25 to a page, while the search box is
   empty; clear it to carry over a ticket from another cycle. A plan holds at
   most 100 items.
4. **Give each ticket its repository.** Choose it in the item's row. minions
   fills it in when the ticket already has work in a repository, or when there's
   only one. To add many tickets to the same repository, choose it under
   **Repository for added tickets** in the **Add tickets** window first. If a ticket changes several
   repositories, choose **+ Add another repository** next to it in the search
   results. You can't save until every item has a repository.
5. **Give each repository its checkout.** **Checkout**, next to the repository,
   lists that repository's checkouts. It also lists folders that don't have Git
   yet, under **No Git yet (any repository)**, because any repository can be
   cloned into them. Leave it on **Choose later** if you don't know yet. A
   checkout that's reserved for other work can still be planned. Planning a
   checkout doesn't reserve it or clone anything; you do that from the
   ticket's row. Once saved, an item whose work already has a reserved checkout
   shows that one instead.
6. **Order them and set prerequisites.** Use the arrows to set the order.
   **Add…** under an item makes it wait for another item in the same plan, for
   example a ticket's web change waiting for its API change. An item can't be
   removed while another item waits for it, and prerequisites can't form a loop.
   - **Choose what clears each prerequisite**: *branch ready* (same repository
     only, for stacked work), *PR merged* (the default), *on beta*, *in
     production* or *marked Done*. *Branch ready* means the pull request is open
     or the work item is past **In development**. Setting the work item to
     **Done** clears any of them.
   - **Warnings** point out a ticket in the plan that Linear says blocks this
     one, or that this ticket's title or description mentions. Choose **Add**,
     or **Not a prerequisite** to dismiss it. Save the plan to get warnings for
     tickets you just added. Linear's links arrive with the next ticket refresh.
   - **Tick Ready** once you've looked for prerequisites. Until then, the
     queue shows *Prerequisites not checked* instead of *No prerequisites*.
7. **Keep your changes.** **Save** keeps them; **Cancel** drops them. They stay
   in the editor while you switch tabs, until you save or cancel. If you
   leave the plan, reload or close the page with unsaved changes, minions or
   the browser asks before dropping them. Opening a session over the plan keeps
   them. If the plan is saved somewhere else meanwhile, your changes stay on
   screen so you can note them, but can't be saved: choose **Cancel** to load
   the latest plan, then make them again.
8. **Mark it inactive when it's over.** **Mark inactive**, next to the plan's
   name, moves a finished or parked plan below the active ones in the list and
   leaves it out of skill launch forms. It keeps its tickets and queue, and
   **Mark active** brings it back.

### Reading the queue

- **Queue** shows the plan's items in order.
- **Tickets in the plan's cycles that the plan leaves out** are counted above
  the queue, so nothing in a cycle goes unnoticed. Open that line to list them.
- **Each row is one item**: the ticket, its repository and checkout, whether
  the item is Ready, Waiting or Done and why, and the ticket's work item in that
  repository, whether it's the ticket's own or linked from another ticket,
  with its status, branch and next step. Change the item's status right in the
  row.
- **The checkout** is the one reserved for the work item, or else the planned
  one, with a note such as *Planned, not reserved* or *Reserved for other
  work*. Its name links to its row in **Checkouts**.
- **What a Ready item needs next** is a link:
  - **Choose a checkout** opens the plan's **Tickets** tab.
  - **Reserve its checkout** opens the ticket's row in **Tickets**, where you
    reserve one.
  - **Next step available** opens the work item's row in **Workspace**, where
    the **Next step** column says what to do.
- **Waiting: Checkout reserved for other work** means another ticket has the
  planned checkout. Unreserve it there, or plan a different one.
- **Prerequisites** show what each one waits for, with a ✓ once it's cleared.
  minions reads merges from GitHub but can't see deployments, so beta and
  production clear only when you say so, in either of two ways:
  - Set **Not deployed** next to the work item's status to **On beta** or **In
    production**. This counts for every item and plan that waits for it.
  - Choose **Mark cleared** on the prerequisite. This works for any
    prerequisite, even one without a work item, and counts only there.
    **Undo** takes it back. Changing what clears it asks again.
- **Claimed by** shows the coordinator working on the item and when its claim
  expires. **Release** takes the claim away.
- **Test evidence** shows the latest test in each environment: its result,
  commit, summary and links. It turns **Out of date** when the pull request's
  head is no longer that commit. Without a pull request there's nothing to
  compare with.
- **Ready is a suggestion.** The queue doesn't reserve a checkout, start an
  agent or deploy anything. A merged pull request doesn't count as shipped.
- **Done** means you set the item's work item to the **Done** workflow status,
  or it's **Merged** and you set it to **In production**.
- **To carry an item into another plan**, add the ticket there in the same
  repository. Its work item stays with the ticket, so nothing is copied.
- **If someone else saves the same plan first**, your save is refused rather
  than overwriting theirs. Reload and make your changes again.

### Letting a coordinator read a plan

An agent that coordinates a plan, such as the bundled
[`minions:coordinate-plan` skill](#the-bundled-skills), can use a small JSON API instead of
reading the screen. It works only from this machine.

1. In **Settings → API Keys**, name a token and choose **Create token**.
   Copy it then, with the copy icon next to it; minions doesn't show it again. It lasts 90 days, and
   **Revoke** ends it sooner and releases what it claimed.
2. For a skill you start from minions, tick **Agent access token** in the skill's
   settings, then choose a token by name in the launch form. It starts on the one you
   last used for that skill, or else your newest. minions keeps your tokens encrypted in
   its database and passes the skill the chosen one as `MINIONS_TOKEN`, so there's
   nothing to copy or restart. A resumed conversation keeps its token, or gets your
   newest if that one has expired or been revoked. The form warns you when you have
   none. Tokens created before minions kept
   them still work where you use them now, but can't be passed to a skill: create a
   new one.
3. For a coordinator you start in your own terminal, copy the token and set
   `MINIONS_TOKEN` to it there.

The plan's id is in its address, `/plans/<id>`.

```sh
api=http://localhost:4107/api/plans
auth="Authorization: Bearer $MINIONS_TOKEN"
json="Content-Type: application/json"

curl -H "$auth" $api          # active plans
curl -H "$auth" $api/$PLAN    # one plan's queue, in order

# Claim an item, or renew your claim. minutes is 1 to 240, 30 by default.
curl -H "$auth" -H "$json" -d '{"holder":"Otter","minutes":30}' \
  $api/$PLAN/items/$ITEM/claim
curl -X DELETE -H "$auth" -H "$json" -d '{"holder":"Otter"}' \
  $api/$PLAN/items/$ITEM/claim

# Record a test. result is passed or failed; summary and links are optional.
curl -H "$auth" -H "$json" $api/$PLAN/items/$ITEM/evidence -d '{
  "commit": "3f2a9c1", "environment": "beta", "result": "passed",
  "summary": "Signed in and saved a survey", "links": ["https://example.com/run/1"]}'
```

- **A claim covers the ticket's work in that repository**, in every plan. While
  someone holds it, another claim is refused with status 409. Only the same
  holder with the same token can renew or release it.
- **Claims are cooperative.** They stop two coordinators that both claim, not
  one that doesn't ask.
- **The API can't clear a prerequisite or say where something is deployed.** A
  person does that in the queue.

## Idle sign-out

minions signs you out after a period without keyboard, mouse or scroll input.
Activity in any open tab counts for all of them; dashboards refreshing on their
own and agent output in a terminal do not. Typing into a terminal does. The server
enforces the limit too, so a sleeping laptop is signed out when it wakes.

Two limits are set for the whole installation in **Settings → Sign-in**, and only
administrators can change them:

| Setting | Starts at | Meaning |
| --- | --- | --- |
| Default idle timeout | 30 minutes | Applies to anyone who hasn't chosen their own |
| Maximum idle timeout | 2 hours | The longest limit anyone can choose |

Each user can pick their own limit, up to the maximum, in **Settings → Sign-in →
Sign me out after inactivity** or under the account menu → **Edit profile** →
**Sign out after inactivity**, or choose **Use default**. The
choice is saved to your account, so it follows you to other browsers. Choosing
longer than the default shows a warning: an unattended browser stays signed in,
with access to this machine's terminals, for that long. If an administrator
lowers the maximum, longer choices are shortened to it.

## All sessions for a checkout

In a checkout's Actions column, in Workspace or Checkouts, **All sessions**
sits beside the numbered **Sessions** button, which shows only while a session is
open. Sessions opens the last terminal you used there; All sessions lists every
session in the checkout, even if it has no reserved ticket.

The browser shows ten entries at a time, newest recorded activity first.
Choose **Open terminal** for a running shell or harness, or **Resume
conversation…** to reopen the recorded Codex, Claude or Antigravity conversation
after its terminal ends. Resume runs in the original checkout without resending
a prompt or changing branches. Before it starts, it asks for the
model, reasoning effort, auto mode and YOLO, already set to what the conversation
was using, and for fast mode, set to your last choice for that harness. A session
that ran in YOLO mode is marked in red, and so is the prompt while YOLO is
selected. If the checkout is now on a different branch, minions suggests
switching back first, but you can resume on the current branch. A conversation
whose ID minions never learned can't be resumed here.
Antigravity reports its conversation ID only once its inbox hooks are connected
in Settings.

Explicitly stopped harness sessions are hidden by default; select **Show
closed harness sessions** to see them. Sessions interrupted by a reboot are
shown by default. Sessions that were cleaned up automatically before this
feature existed were recorded as stopped, so they are hidden too: select the
checkbox to find an older conversation. Closed shells are not resumable.

To look across every checkout instead, open **Sessions** and set **Status** to
**Closed**. It lists your own ended harness sessions, each with a button to
resume it.

## Inbox

The inbox lists what the agent sessions minions starts are
waiting on you for: **Tool approval requested**, when an agent wants to run
something, **Question for you**, when an agent asks you a question while it
works, and **Waiting for your input**, when an agent has finished its turn.
Antigravity sends questions and finished turns, not tool approvals: it has no
hook for them, so answer those in its terminal. Each item's chip names the
harness in its color, as set in **Settings → Harnesses**.
Questions show for sessions started after this was added; an agent already
running keeps the hooks it started with.
Open it from the inbox button in the top bar; its badge counts the open items
you haven't read yet. Read and needing attention are separate: opening an item
marks it read, but it keeps waiting until you dismiss it or the agent moves on.

<img src="images/agent-inbox.webp" width="432" alt="The inbox: under Needs attention, a Codex tool approval and a question from Claude, both unread; under History, items the agent moved on from or you dismissed">

- **Needs attention** lists open items, unread ones first and the newest at the
  top of each group. Each shows the harness, checkout, ticket, PR, branch, session
  name, tool name and age. **Open**, or a click anywhere on the card, opens that
  session's terminal and marks the item read, so the badge no longer counts it.
- **Read** or **Unread** on an item says whether it's counted; click it to
  switch.
- **The eye** previews the terminal's screen while it's running: rest the pointer
  on it for a moment, or click to show it at once. Click the preview to open the
  terminal.
- **The clock** shows the last 25 non-blank lines of the terminal as they were
  when minions saved the event (within half a second of the hook), so you can see
  what the agent was asking or what it finished with after the terminal has
  moved on. Items from a terminal that had already closed don't have one.
- **Waiting for your input** means the agent stopped and is ready for your next
  prompt, not that the ticket is done, the tests passed, or the PR is ready. It
  leaves the list when that terminal closes.
- Each session has at most one item: its newest. An item clears on its own when
  the agent moves on, either because the session sent something newer or
  because you sent it a new prompt. Otherwise choose **Dismiss**, or **Dismiss
  all read** to clear every read item at once, after confirming.
- **Dismissing only clears the item in minions.** It sends nothing to the
  terminal, so an agent waiting for approval stays paused until you approve or
  deny in its own prompt.
- **History** lists items that no longer need you, most recent first, tagged
  **Dismissed**, **Agent moved on**, **Seen in terminal** or **Terminal closed**.
  Scroll it for older ones, or type part of a terminal's name to filter it.
- An item whose terminal has ended shows a play button when its Codex, Claude or
  Antigravity conversation can be resumed. It asks for the model, reasoning
  effort, auto mode, YOLO and fast mode, as
  [All sessions for a checkout](#all-sessions-for-a-checkout) does, then opens the
  resumed conversation in a new terminal. If that conversation is already running
  in a newer session, the item shows **Open** for it instead. Otherwise it reads
  **Session unavailable**; hover over it for the reason. It can still be
  dismissed.

When an item arrives while minions is open, a notice appears in the upper right,
under the inbox button.

<img src="images/agent-inbox-toast.webp" width="440" alt="A notice in the corner: Codex is asking for approval to use Bash, with buttons to open the inbox, dismiss the item and open the terminal">

- **Open**, or a click on the notice, opens the agent's terminal. **Dismiss**
  dismisses the item, and the inbox icon opens the inbox. Hiding the notice with ×
  leaves the item in the inbox.
- Any of these also removes the notice from your other minions tabs in the same
  browser.
- Opening the inbox, reminders or the account menu hides the notices, and
  reloading the page doesn't repeat old ones.
- **No notice appears for the terminal you're already in.** If its tab is in front
  and has the keyboard, an approval is marked read but stays open, and anything
  else goes straight to History as **Seen in terminal**.
- To hear about items while you're in another tab or app, choose **Turn on
  browser notifications** in the inbox (or **Get these as browser
  notifications** on a notice) and allow them when the browser asks. Each new
  item then also raises a system notification whenever the minions tab isn't
  in front; clicking it opens the terminal. The notification goes away when the
  item clears. If you block notifications, allow them again in the site's
  browser settings.

From the agent's hooks, the inbox stores only the event kind, the agent, a
session identifier, the time and the tool's name; the hooks never pass on
prompts, commands, tool arguments, transcripts or environment values. Each
item also stores the last 25 lines of the terminal as minions reads it, which
holds whatever the agent printed there, secrets included. Only you can see your
items.

### Where alerts are set up

Each harness reports to the inbox through hooks. There's nothing to set up in
the inbox itself; the **?** next to its title summarizes this section.

- **Claude Code and Codex:** minions adds the hooks to each session it starts,
  so there's nothing to configure. Codex runs only hooks you've approved: the
  first time, type `/hooks` in the session and trust the four
  `minions-agent-hook` entries (see [Approving the hooks](#approving-the-hooks)).
  If Codex alerts stop, check `/hooks` first. Sessions started before alerts
  worked need a restart.
- **Antigravity:** it reads hooks only from its own configuration, so choose
  **Connect to the inbox** on its row in **Settings → Harnesses**. That adds a
  `minions-inbox` entry to `~/.gemini/config/hooks.json`. If that file was
  edited and alerts stopped, disconnect and connect again.
- **Every harness:** alerts are on unless `MINIONS_AGENT_NOTIFICATIONS` is
  exactly `false`. The line under the inbox's title shows whether events are
  arriving, and why not when they aren't.

### Turning it on

The inbox is on by default, with `mix phx.server` and in a production build.
Only `MINIONS_AGENT_NOTIFICATIONS=false`, exactly, turns it off; any other
value leaves it on. Node.js must be installed, since the hook helper runs on
it. Each Codex or Claude session minions starts afterwards gets:

- a `MINIONS_LAUNCH_ID` environment variable, an opaque ID minions maps to that
  terminal, and
- PermissionRequest, Stop, UserPromptSubmit and PreToolUse hooks that run a small
  helper through a launcher that starts the current Node.js. PreToolUse is
  limited to the agent's question tool. minions installs both in its private
  directory, `~/.local/state/minions-<id>/agent-notifications`
  (`MINIONS_AGENT_NOTIFICATIONS_DIR` moves it; keep it outside every repository
  and worktree). Claude gets the hooks through `--settings` pointing at a file
  there; Codex gets them as `-c hooks.PermissionRequest=…` and similar options.

Neither changes your user or project hook configuration, and your own hooks
keep running. The helper never approves, denies or continues anything: it
prints nothing, always exits successfully, and gives up after three seconds.
If it can't save an event, the agent carries on and the inbox's status line
says what went wrong.

Antigravity sessions get the same launch ID, but not the hooks: Antigravity
reads hooks only from its own configuration. Choose **Connect to the
inbox** on its row in **Settings → Harnesses** once. Its hooks then run
for every Antigravity session, including ones minions didn't start; the
helper ignores any session without a minions launch ID.

### Approving the hooks

A hook is a command the agent runs when it asks for approval, asks you a
question, finishes a reply, or receives your prompt. The prompt hook records only
that a prompt arrived, never its text. Each agent decides whether to run the
minions hooks.

**Codex runs only hooks you have approved.** The first time a Codex session
starts with the minions hooks:

1. Type `/hooks` in that Codex session.
2. Trust the four minions entries: PermissionRequest, Stop, UserPromptSubmit
   and PreToolUse. Their names start with "Minions inbox", and each command runs
   `minions-agent-hook`.
3. Trigger an approval and check that it appears in the inbox.

Codex skips a hook it hasn't approved and shows no error, and so does minions:
the inbox just stays empty for Codex. If Codex approvals stop arriving, check
`/hooks` first.

Codex remembers an approval by a fingerprint of the hook's exact command. The
command names only a launcher in the minions directory, `minions-agent-hook`,
which minions rewrites to point at the current Node.js. Upgrading or switching
Node.js, for example with nvm, therefore keeps the approval. Codex asks again,
and skips the hooks until you approve, only after one of these changes:

- **The minions directory changes.** Setting `MINIONS_AGENT_NOTIFICATIONS_DIR`
  or moving the minions checkout, whose path names the default directory,
  changes the helper's path.
- **minions changes the hook command** in an update.

Approve the new entries the same way. Don't use
`--dangerously-bypass-hook-trust`: it would also run hooks you haven't
reviewed.

**Claude Code** has no separate step for hooks passed with `--settings`; it
runs them along with your own. It still asks its usual question about trusting
a folder the first time a session starts in it, and the hooks run only after
you accept. If Claude asks you to review the minions hooks, approve the entries
that run `minions-agent-hook`.

**Your answers in the agent stay yours.** Approving the hooks lets them report
events; it doesn't approve any tool. The agent still asks you before each tool
call it would ask about anyway, and minions never answers for you.

Sessions started before you turned the inbox on don't report events; start a
new session.

### What it covers

- Codex reports approvals and stops through its PermissionRequest and Stop
  hooks. A stop that repeats within one turn is recorded once.
- Claude Code reports approvals through PermissionRequest and stops through
  Stop; a repeated stop for the same prompt is recorded once. PermissionRequest
  does not fire for a sandboxed command's network request, so those prompts
  never reach the inbox. minions does not also listen to Claude's delayed
  `permission_prompt` notification, which would report the same approval twice.
- Codex and Claude Code report questions through PreToolUse, for their question
  tool only.
- Antigravity reports questions through its PreToolUse hook, when it
  calls `ask_question`, and finished turns through Stop, once the session is
  fully idle. A new prompt (its first PreInvocation) closes the open items.
  It has no hook for approvals, so they never reach the inbox. It runs
  connected hooks without asking you to approve them.
- Two approvals for the same tool are two items. minions can't tell when you
  answered an approval, so an approval stays open until that turn finishes,
  you send a new prompt, or you close it.

Verified with real sessions of codex-cli 0.174.0, Claude Code 2.1.332 and
Antigravity CLI 1.5.25. In Codex and Claude Code, an approval reached the inbox
within half a second while the agent showed its own prompt as usual, and each
finished response arrived keyed by Codex's turn ID or Claude's prompt ID. Codex
lists the minions hooks under a
`<session-flags>` source in `/hooks`, and Claude under "Startup settings
(--settings option)"; your own hooks keep running alongside them.

An agent asks for approval only when its own settings say to. A Codex session
started in YOLO mode never asks, and auto mode handles many prompts on its own,
so those sessions mostly report finished responses. Uncheck **Auto mode** when
you start a session to see its approvals.

To confirm on your own installation:

1. Start a Codex session from minions and approve its hooks in `/hooks`.
2. In it, trigger an approval and let a response finish. Check that both reach
   the inbox, that **Open** opens that session, and that the agent's
   own prompt still works.
3. Do the same with a Claude session, accepting the folder trust question if
   Claude asks.
4. Connect Antigravity in **Settings → Harnesses**, ask an Antigravity session
   to ask you a question, and check that it reaches the inbox with an
   Antigravity chip.

### Turning it off

Restart minions with `MINIONS_AGENT_NOTIFICATIONS=false`. New sessions start
without the minions hooks or launch ID, and running sessions keep theirs until
they end; with ingestion stopped, their events stay in the spool directory and
are picked up if you turn the inbox on again. The inbox and its open items stay
visible until you clear them. Nothing to remove from Codex or Claude
configuration: the hooks were only ever passed on each session's command line.
To also drop the trusted entries from Codex, use `/hooks`.
Antigravity's hooks stay in its configuration until you choose
**Disconnect**; without a launch ID they do nothing.

### How events travel

The helper writes each event as a small JSON file into a private spool directory
(`0700`, files `0600`), writing a temporary file and renaming it when complete.
minions reads the spool at startup and every half second, checks each file's
format and that its launch ID belongs to a session of that agent, and saves it.
It deletes a file only after the row is saved or found to be a duplicate, so an
event survives a restart and appears once. Files it can't read are moved to a
`quarantine` directory, kept for at most seven days and 200 files. A full spool
(1,000 waiting files) makes the helper skip new events rather than slow the
agent down; the inbox reports it.

### Purging old items

minions deletes inbox items whose event happened longer ago than **Keep items
for (days)** in **Settings → Inbox**: 60 days unless you change it, and up to
ten years. The purge covers open items and History alike, for every user, and
runs every **Run the purge every (hours)**, 24 unless you change it, even while
nobody is signed in. A new setting takes effect within a minute; the section
shows when the last purge ran.

## Reminders

The bell in the top bar holds reminders for yourself; nobody else sees them.

1. Type a **Message** of up to 1,000 characters.
2. Choose **In** and an amount of time, or **At** and a date and time.
3. Choose **+ Add reminder**.

The window lists your upcoming reminders, where you can edit or delete each one.
Drag it by its heading to move it. When a reminder is due, it appears over the
page and stays there until you choose **Dismiss** or **Snooze**. minions has to be
open in a browser to show it; one that came due while it was closed appears the
next time you open it.

## Scrolling through tables

The long tables load as you scroll: Documents, Plans, Directories, Workspace, Checkouts,
Pull Requests, tracked Tickets, Sessions, reminders and both lists in the inbox.
They fetch 25 rows at a time as you reach either end, and the line at the bottom, such as
**Rows 1–25 of 140**, says where you are and stays in view as you scroll. To jump straight to the first or last
row, drag the scrollbar to the top or bottom, or press Home or End.
**Settings → Skills** loads every skill at once and shows the same line.

When the filters have scrolled out of view, the arrows that float at the top
bring them back.

A document's versions and a checkout's sessions have **Previous** and **Next**
instead. With more than one page, you can also type a page number and choose
**Go**; a number past either end goes to the first or last page.

## Refresh intervals

Each refresh interval is set in the settings tab of what it refreshes, and
applies to everyone using the installation:

- **Settings → Checkouts → Refresh:** Git state while sessions are
  active and while idle, and full checkout scans. Checkouts without an open
  session always use the idle interval.
- **Settings → Tickets → Refresh:** incomplete tracked tickets,
  whichever ticket system they come from. Completed and canceled tickets
  refresh once a day until you archive them.
- **Settings → Git → Refresh:** pull request, review and merge checks.
- **Settings → Harnesses → Usage checks:** each harness's usage.

[PR assessments that run on their own](#pull-request-assessments) are checked for
every 15 minutes, which isn't a setting.

Background refreshes run only while someone has used minions in the last five
minutes, and Git state polling pauses while the browser tab is in the
background. Saving one tab's intervals leaves the others as they were.

## Typical workflow

1. Find a ticket in **Tickets → Find** and choose **Track**.
2. On its row, choose **Choose a repository or checkout**. Then either:
   - **use a checkout you already have:** pick a free one and reserve it; or
   - **clone a repository:** pick the repository and a folder under one of your
     directories, then choose **Clone**. An empty folder is cloned
     into directly; otherwise the clone goes in a new folder inside it.
     **New folder** creates one. Folders inside Git checkouts and reserved
     folders aren't offered.

   If you haven't added a directory, or minions hasn't found a repository yet,
   the dialog offers **+ Add directory** and **Scan directories**. The
   directories you add are listed on the **Directories** page.
3. Create the branch. Your skill or agent can do it, or choose **History** on the
   checkout's row, then **Prepare branch**: minions updates `main` and creates a
   branch named after the ticket.
4. From the checkout's **New session** menu, start one of your
   [skills](#skills) or a plain agent session.
5. Watch and steer the agent in the browser terminal. Take control when you
   need to type.
6. When the PR is up, run **Assess PR** to summarize review feedback,
   failed checks and merge conflicts.
7. Move the work item's status yourself as it progresses, and choose
   **Unreserve** when you're done with the checkout.

## Usage tips

- **Filters are remembered** in your browser. If a list looks short, look for
  the "N filters" chip and click its ⓧ to clear them.
- **Some filters take several values.** Repository (on Workspace, Checkouts
  and Pull Requests), Workflow status, and Team and Cycle on
  **Tickets → Tracked** open a list of checkboxes; check several to see rows
  matching any of them. A ticket's team is the part of its ID before the number,
  such as `PROJ` in `PROJ-1234`: a Linear team, a Jira project or a GitHub
  repository. Cycle includes **No cycle**.
- **The Sessions filter** (**Has sessions** in Directories) on Workspace, Checkouts, Pull Requests,
  **Tickets → Tracked** and **Directories → Active** shows only rows with no
  open agent session or shell (**None**), or only those with at least one
  (**Some**). It counts everyone's sessions, not just yours. A ticket's
  sessions are those in the checkouts reserved for it; a directory's are those
  in the folder itself, not in checkouts beneath it.
- **The Checkout filter suggests names.** Type a few letters in order to narrow
  it: `cpm` finds `customer-profile-manager`. Use the arrow keys and **Enter**,
  or click, to pick one; picking a name shows only that checkout. **Esc** closes
  the list, and pressing it again clears the text.
- **Skills are configurable.** In **Settings → Skills** each skill gets a
  command or prompt, launch-form fields and sample prompts. On the launch form,
  **+ Add** copies a sample prompt into Additional instructions.
- **Launch choices stick.** The harness you last used, and each harness's model,
  reasoning effort, auto mode, fast mode and fullscreen choice, are saved for the next
  launch, as are a skill's additional instructions. They are labelled "(Saved)".
- **Preview a launch.** **Preview** on the launch form shows the exact command
  minions will run, without running it.
- **Fast mode costs more.** **Fast**, for Claude Code and Codex, gives quicker
  replies on models that support it, but can use up your limits or credits
  sooner. Unchecked, the session starts with fast mode off, even if the harness's
  own settings turn it on. Pull request assessments never use it.
- **Auto mode approves many actions for you.** With **Auto mode** checked, the
  harness approves many actions without asking you and asks about risky ones.
  Unchecked, it asks for your approval instead, even if the harness's own settings
  turn auto mode on. It starts checked for Claude Code and Antigravity, and
  unchecked for Codex. Auto mode and YOLO can't both be on: checking one unchecks
  the other. Both can be off.
- **YOLO mode never sticks.** The **YOLO** checkbox on the launch form is
  not saved: it starts off every time you start a harness, because running
  without approval prompts or a sandbox is too dangerous to do by accident.
  Unchecked, it is off even if the harness's own settings skip approvals, and
  **Auto mode** decides what the harness asks about.
  Resuming a conversation shows what its last run used, in red when YOLO was on,
  and asks before it starts.
- **Closing the panel doesn't stop the agent.** Sessions keep running in tmux.
  Reopen the checkout to reattach. Use **Stop session** to end one. See
  [How minions uses tmux](#how-minions-uses-tmux) for fullscreen mode, scrollback
  and the right-click menu.
- **Double-click + for a shell.** In a checkout's session tabs, clicking **+**
  opens the **New session** menu; double-clicking it starts a shell straight
  away, like **Shell** in that menu or its keyboard shortcut (Shift-Cmd-S on a
  Mac, Ctrl-Shift-S elsewhere).
- **Use the refresh icon beside a branch or pull request** to recheck just that
  one right away instead of waiting for the next sync.
- **Sort by several columns** with Shift-click on the column headers.
- **Export and import skills** from Settings to share them with another
  installation.
- **Keep notes on a checkout.** Choose **+ Add** in the notes column of any
  table, or the pencil beside existing notes. They also show in the session
  menu, the sidebar's session cards and the session panel. Rest the pointer on
  shortened notes, or click them, to read them whole.

## Architecture

minions is one Elixir application built on Phoenix and the Ash Framework, running
on the BEAM, with a PostgreSQL database and a React front end, all on the same
machine. It drives the command-line tools you already use
(`git`, `gh`, `tmux`, `claude`, `codex`, `agy`) rather than reimplementing them.

```mermaid
flowchart LR
  Browser["Browser<br/>React · TanStack Query · xterm.js"]
  subgraph BEAM["BEAM: one Elixir node"]
    Phoenix["Phoenix<br/>pages · RPC"]
    Channels["Phoenix Channels<br/>terminal WebSockets"]
    Ash["Ash resources<br/>actions · validations · policies"]
    Oban["Oban jobs<br/>GitHub sync · scans · PR checks"]
    Term["Terminal bridge<br/>erlexec"]
  end
  PG[("PostgreSQL")]
  CLI["git · gh · tmux · claude · codex · agy"]
  Browser -- "localhost RPC" --> Phoenix
  Browser -- "localhost WebSocket" --> Channels
  Phoenix --> Ash
  Channels --> Term
  Oban --> Ash
  Ash --> PG
  Oban --> CLI
  Term --> CLI
```

![minions architecture diagram](images/architecture.webp)

[View this diagram on mermaid.ai](https://mermaid.ai/d/471eff8f-7c16-4033-bd8d-409a00e7922e)

### PostgreSQL

**Role:** the only store of state: users and their sign-in tokens, tickets,
checkouts, reservations, work items, pull request snapshots, skills, settings,
documents, workflow history, and Oban's job queue. Schema changes are Ash-generated
migrations (`mix ash.codegen`, `mix ash.migrate`).

**Security profile:**

- minions connects as a dedicated, non-superuser login that owns only the
  `minions_dev` and `minions_test` databases. Require password authentication
  (`scram-sha-256`) for it in `pg_hba.conf`.
- Its password lives in `config/database.secret.exs` (git-ignored, mode `0600`)
  or in `MINIONS_PGUSER`/`MINIONS_PGPASSWORD`.
- Jira API tokens, Linear API keys, OAuth tokens, client secrets and agent access tokens are encrypted in the database
  with AES-GCM (AshCloak). The key is in `.local/vault.key` or `MINIONS_VAULT_KEY`,
  never in the database, so a database dump alone doesn't reveal them.
- Passwords are stored as bcrypt hashes.
- Everything else, including documents and workflow history, is stored in plain
  text. Anyone who can read the database can read it, and anyone who can write to
  it can change history. Treat database access as full access.

### The BEAM

**Role:** the Erlang virtual machine runs minions as one node with many
lightweight processes: the web server, one process per terminal connection,
background jobs, and periodic refreshes. A crash in one process is restarted by
its supervisor without taking down the rest.

- **Oban** runs background work from queues stored in Postgres, one job at a time
  per queue: GitHub sync, checkout scans, ticket refreshes, harness usage
  checks, and pull request assessments.
  Failed jobs retry with backoff.
- **erlexec** starts `tmux attach` for each browser terminal and streams it over a
  WebSocket.

**Security profile:**

- The node runs as your OS user, and so does everything it starts: tmux, agents,
  `git` and `gh`. Anything a minions user can do in a terminal, your account can
  do. This is the main reason not to expose minions beyond this machine.
- External commands are started with explicit argument lists rather than
  command strings, so values such as branch names and paths can't inject shell
  syntax. The one shell use is a fixed internal script that receives its values
  as separate arguments. Skill commands come only from skill definitions saved
  in Settings.
- Each agent session gets only its own GitHub token, through its environment
  (see [GitHub identities](#github-identities)).
- minions doesn't use distributed Erlang. Run with `mix phx.server`, the node
  opens no distribution port. If you build a release, its default is to start
  distribution with a cookie; turn that off (`RELEASE_DISTRIBUTION=none`) unless
  you need it.

### Elixir

**Role:** minions is written in Elixir. Each long-running piece (the terminal
bridge for one browser, the refresh loop, a job) is a supervised process, so a
failure is contained and restarted instead of crashing the server. Pattern
matching and `{:ok, ...}`/`{:error, ...}` results keep failure handling explicit.

**Security profile:**

- Code is compiled ahead of time; nothing from users is evaluated as Elixir.
  Skill argument templates are handled by minions' own small template parser
  (fields, workspace values and a fixed list of filters), not by `eval` or EEx.
- Configuration that holds secrets in production (`MINIONS_SECRET_KEY_BASE`,
  `MINIONS_TOKEN_SIGNING_SECRET`, the database password, `MINIONS_VAULT_KEY`) is read
  from the environment in `config/runtime.exs`. The literals in `config/dev.exs`
  and `config/test.exs` are for local development and tests only.

### Phoenix

**Role:** Phoenix is the web layer. It serves the React page, the sign-in screen
(a small LiveView) and the administrator's **Manage users** page, and handles:

- **RPC** at `/rpc/run`: plain HTTP POSTs that run one Ash action each. This is
  how the React app reads and changes everything.
- **WebSockets and Phoenix Channels** at `/agent-socket` for live terminals. Each
  open terminal joins a channel (`agent:<session>`); keystrokes flow up it and
  terminal output flows down it as soon as tmux produces it, with a short replay
  of recent output when you reconnect. Phoenix PubSub lets several processes
  watch the same session, and one browser at a time holds control. A second
  socket, `/document-socket`, tells open editors when a document is saved.

**Security profile:**

- **Local only.** Every browser request passes a plug that rejects anything not
  from `127.0.0.1`/`::1` with a `localhost`-style host, and production binds to
  `127.0.0.1`. This also blocks pages on other sites that try to reach minions
  through DNS rebinding.
- **Signed-in users only.** The page and RPC require a session; **Manage users**
  also requires an administrator.
- **CSRF protection** on forms and on every RPC call, plus Phoenix's secure
  browser headers.
- **Channel connections are checked three times.** The WebSocket must come from
  this machine and from the `localhost` origin; it must carry a signed token,
  valid for 60 seconds, that names the session and its owner; and joining the
  channel re-checks that you still own the session and that it's still running.
- **Sign-out closes terminals.** Signing out, or being signed out for
  inactivity, disconnects all of that user's channel connections at once.
- **Idle sign-out** on the server as well as in the browser
  (see [Idle sign-out](#idle-sign-out)).
- Stopping a machine-wide tmux session from **Sessions** needs its own signed
  token, so the browser can't stop arbitrary sessions by name.
- Development-only tools (LiveDashboard, the mailbox preview, and AshAdmin for
  administrators) aren't included in production builds.

### Ash Framework

**Role:** every piece of data is an Ash resource with declared attributes,
actions and validations, backed by Postgres through AshPostgres. Business
operations are Ash actions, and AshTypescript generates the typed TypeScript
client the React app calls, so the browser can only call actions that are
explicitly exposed. Ash Authentication handles usernames, passwords and
sign-in tokens.

**Security profile:**

- Sign-in tokens are JWTs that are also stored in the database, so signing out or
  changing a password revokes them. Public registration is off.
- Validations run on the server for every action, whatever the browser sends:
  for example skill templates, idle-timeout limits and field formats.
- **Authorization is coarse.** Every RPC action requires a signed-in user.
  Beyond that, Ash policies restrict user accounts (only administrators create
  users or set passwords; you can edit only your own profile), Linear and Jira
  connections, inbox items and reminders (yours only). Changing the Sign-in
  limits, the Linear OAuth app or the shared ticket systems requires an
  administrator.
  Most other resources have no per-user policy, so any signed-in user can use
  any exposed action on them: tickets, checkouts, documents, skills, and the
  other settings (tmux, models, prompts, refresh). See
  [Known issues and caveats](#known-issues-and-caveats).

### React

**Role:** the dashboard is a single React app built with esbuild and served by
Phoenix. TanStack Query fetches and caches RPC data and refreshes it on a timer;
TanStack Table renders the lists; xterm.js draws terminals; Quill edits prompts,
documents and sample prompts.

**Security profile:**

- The browser holds no secrets: no saved GitHub, Jira or Linear tokens, and no database
  access. It sees only what RPC actions return; secrets are never included.
- The session cookie is set by Phoenix, and every RPC call sends the CSRF token.
- Rich text is stored as Quill's structured format (Delta), not HTML, and React
  escapes what it renders.
- Browser storage (`localStorage`) holds only conveniences: filters, layout,
  unsent instructions, and idle-activity timestamps. Clearing it loses nothing
  important.
- A terminal is a real shell on your machine. Anything typed or pasted into it,
  including by an agent, runs as your OS user.

## Security recommendations

- **Keep minions on this machine.** Do not change the localhost-only binding or put
  it behind a proxy that reaches other machines. Signed-in users get shells as
  your OS user.
- **Require password authentication or stronger on the Postgres server.**
  Configure `pg_hba.conf` so the minions login must authenticate with
  `scram-sha-256` (or certificates or another stronger method) for both Unix
  sockets and TCP, listed before any `trust` or `peer` rules. Supplying a
  password from minions does nothing if the server still lets connections in
  without one, and any local process could then read or change every ticket,
  document, setting and workflow record.
- **Keep the minions database login unprivileged.** It should own only
  `minions_dev` and `minions_test`, without superuser or create-database rights.
- **Protect the secrets on disk.** Keep `config/database.secret.exs`
  and everything in `.local/` readable only by you (`chmod 600`), out of Git, and backed up
  separately from the database.
- **Leave sign-up off.** Only administrators should create accounts; give each
  person their own, and keep `admin` for recovery.
- **Keep idle sign-out short.** The 30-minute default is a reasonable maximum for
  most people; raise the system maximum only if you need to.
- **Choose GitHub identities with care.** An agent can read its session's GitHub
  token, so give it an account whose access you'd give the agent.
- **Turn off Erlang distribution in releases** (`RELEASE_DISTRIBUTION=none`)
  unless you need it.

## Known issues and caveats

- **Documents are not private.** Every signed-in user can view, edit and delete
  every user's documents. Do not put anything in Documents that other users of
  this installation shouldn't see or change.
- **Most data is shared.** Tickets, checkouts, reservations, pull requests and
  workflow history are visible to all signed-in users, and the Sessions page
  lists every tmux session on the machine. Only Jira and Linear credentials,
  profile and terminal settings, inbox items, reminders, and which terminals you
  can attach to are per user.
- **Most settings are shared and open to every user.** Any signed-in user can
  change skills, harnesses, models, prompts, and the tmux, inbox and refresh
  settings, for everyone. Only user accounts, the Sign-in limits, the Linear OAuth
  app, enabling ticket systems and adding GitHub Issues repositories require an
  administrator.
- **History is not tamper-proof.** The workflow history is append-only in the
  app, but anyone with database access can change it.
- **The inbox sees only what the hooks report.** Claude Code's sandboxed
  network prompts never reach it. Codex reports nothing, and shows no error,
  until you approve its hooks in `/hooks`, and asks again if the minions
  directory moves. Closing an item doesn't tell minions the prompt was
  answered. See [Approving the hooks](#approving-the-hooks).
- **Sessions end on restart.** Restarting the machine kills tmux, so running
  agent sessions are marked interrupted and must be started again.
- **Files dropped from Finder become copies.** The terminal gets the path of a
  copy in the temporary folder, not the original, and a file over about 8 MB
  is refused. Folders can't be dropped from Finder. See
  [How minions uses tmux](#how-minions-uses-tmux).
- **The encryption key is not recoverable.** Losing `.local/vault.key` makes
  saved Jira and Linear credentials and agent access tokens unreadable. Each user has
  to reconnect and create a new token.

## More detail

The repository [README](../README.md) lists configuration settings and the
checks to run before committing changes.
