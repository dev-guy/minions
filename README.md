# minions

> [!WARNING]
> **Do not expose minions to the Internet.** Anyone signed in to minions gets
> live terminals on this machine through tmux and can run any command as the
> user running the Phoenix server. minions requires signing in (with Ash
> Authentication, which you can configure), but you decide whether that is
> protection enough. The server only accepts connections from this computer
> (`127.0.0.1` in `config/runtime.exs`). Keep it that way: don't bind it to
> another address, and don't put it behind a proxy or tunnel that reaches the
> Internet.

**The [user guide](docs/user-guide.md) covers what minions does, how to use
it, its architecture, and security recommendations.**

## Preparation

Install Elixir with Erlang/OTP, Node.js with npm, PostgreSQL 16+, git, gh,
tmux 3.6+ (see the next section), and at least one of Claude Code, Codex CLI or the
Antigravity CLI (`agy`). To work on minions itself, also install Betterleaks (see
[Installing Betterleaks](#installing-betterleaks)). Building the terminal helper
requires `make`, a C++17 compiler, and a `SHELL` environment variable.

## Installing tmux

Use `brew install tmux` on macOS with Homebrew or `sudo apt install tmux` on
Debian or Ubuntu. If your package manager offers an older version, follow
the [tmux installation guide](https://github.com/tmux/tmux/wiki/Installing).

Verify the executable and version in the same shell you use to start Phoenix.

```sh
command -v tmux
tmux -V
```

## Installing Betterleaks

`mix precommit` uses [Betterleaks](https://github.com/betterleaks/betterleaks) 2 or
later to check for secrets, and fails if it is missing. You don't need it just to
run minions. Use `brew install betterleaks` with Homebrew, or see its
[installation options](https://github.com/betterleaks/betterleaks#installation).

```sh
betterleaks version
```

## Environment Variables

| Setting | Purpose |
| --- | --- |
| `SHELL` | You should already have this |
| `MINIONS_REBUILD_ERLEXEC` | Optional. Defaults to `1` (build from source). Set to `0` or an empty value to allow a precompiled helper |
| `MINIONS_PGUSER`, `MINIONS_PGPASSWORD` | Optional. Overrides the credentials in `config/database.secret.exs` |
| `MINIONS_PGPORT` | Optional. PostgreSQL port, default `5499` |
| `MINIONS_PORT` | Optional. Server port, default `4107` |
| `MINIONS_SECRET_KEY_BASE` | Optional. Read from `.local/secret_key_base` if not set. Signs browser sessions |
| `MINIONS_TOKEN_SIGNING_SECRET` | Optional. Read from `.local/token_signing_secret` if not set. Signs sign-in tokens |
| `MINIONS_AGENT_NOTIFICATIONS` | Optional. Set to `false` to turn the [inbox](docs/user-guide.md#inbox) off for sessions started afterwards; any other value, or none, leaves it on |
| `MINIONS_AGENT_NOTIFICATIONS_DIR` | Optional. Moves the inbox's private spool and hook helper; keep it outside every repository |
| `MINIONS_TMUX_SOCKET` | Optional. Names minions' [tmux server](docs/user-guide.md#how-minions-uses-tmux) instead of deriving it from the install folder; set it to the old name to keep sessions after moving the folder |
| `MINIONS_VAULT_KEY` | Optional. Base64 32-byte key. `.local/vault.key` is read if not set. Encrypts saved Linear and Jira credentials and agent access tokens |

## Private Directories

Keep `.local/` private (Git ignores it) and back it up to a safe location after starting minions.

If you lose `.local/vault.key`, Jira and Linear credentials must be reestablished and agent access tokens created again. There is no way to recover them. Additional secrets may be added later that use the same key in this file. Be sure to back it up!

## Building

Minions defaults `MINIONS_REBUILD_ERLEXEC` to `1` when Mix builds erlexec. This builds
the terminal helper from source for the version in `mix.lock`. To let erlexec
try downloading a precompiled helper, set `MINIONS_REBUILD_ERLEXEC=0` or pass an empty
value. A downloaded helper may be incompatible with the locked version.

1. Start PostgreSQL on loopback port `5499`. Minions uses this port for both
   development and tests. Check that PostgreSQL is listening with
   `pg_isready -h localhost -p 5499`.

2. As a PostgreSQL administrator, create a dedicated login and give it a
   password. Require `scram-sha-256` for its loopback connections in
   `pg_hba.conf`. Run these commands in `psql`.

   ```sql
   CREATE ROLE minions LOGIN CREATEDB;
   \password minions
   ```

   Copy the example configuration to a private file that Git ignores.

   ```sh
   cp config/database.secret.exs.example config/database.secret.exs
   chmod 600 config/database.secret.exs
   ```

   Replace the example password with the one you just set for the role.

3. Install dependencies, build assets, and prepare the development and test
   databases.

   ```sh
   mix setup
   MIX_ENV=test mix ash.setup
   ```

   `mix setup` creates and migrates `minions_dev`. After both databases exist,
   you can run `ALTER ROLE minions NOCREATEDB;` as a PostgreSQL administrator.
   The role still owns both databases and can run migrations.

4. Create the application administrator and start the server.

   ```sh
   mix run priv/repo/seeds.exs
   mix phx.server
   ```

   Save the generated password in a password manager. The seed prints it
   once, when it creates the account. Rerunning the seed leaves the existing
   password in place.

5. Open [localhost:4107](http://localhost:4107) and sign in as `admin` with
   the generated password.

If the browser terminal disconnects and `:exec` logs
`invalid external representation of a term`, remove the incompatible helper
and rebuild it from the installed dependency. Restart Phoenix afterward.

```sh
rm deps/erlexec/priv/exec-port
MINIONS_REBUILD_ERLEXEC=1 mix deps.compile erlexec --force
```

## Usage

[Getting started](docs/user-guide.md#getting-started) in the user guide walks
through each step, creating your own account, and connecting [Linear, Jira Cloud and GitHub Issues](docs/user-guide.md#ticket-systems).

[Linear](docs/user-guide.md#linear) covers API keys, the OAuth app and the
workspace for ticket links, set in **Settings → Tickets**.

[Skills](docs/user-guide.md#skills) covers adding skills.
[The bundled skills](docs/user-guide.md#the-bundled-skills) covers the optional
Claude Code, Codex and Antigravity plugin in [`harness`](harness/README.md).

## Optional: use HTTPS

minions serves plain HTTP at `http://localhost:4107` by default. Browsers
already treat `localhost` as secure, so HTTPS is optional. To use it, make a
certificate your browsers trust with
[mkcert](https://github.com/FiloSottile/mkcert):

```sh
brew install mkcert nss   # macOS; nss lets mkcert add its root to Firefox
# Debian/Ubuntu instead: sudo apt install mkcert libnss3-tools
mkcert -install           # once per machine; asks for your password
mkdir -p .local/tls
mkcert -cert-file .local/tls/localhost.pem \
  -key-file .local/tls/localhost-key.pem localhost 127.0.0.1 ::1
```

On Linux, Chrome and Firefox both keep their trusted roots in NSS, so install
`certutil` (`libnss3-tools` on Debian/Ubuntu, `nss-tools` on Fedora) before
`mkcert -install`. Homebrew on Linux also works with the `brew` line.

Restart the server. While both files exist in `.local/tls/`, minions serves
HTTPS only, at `https://localhost:4107`, and plain HTTP gets no answer. Delete
them and restart to go back to HTTP.

Before switching, know that:

- **The browser starts fresh.** Browsers keep local storage separately for
  `http://` and `https://`, so the Sessions list in the sidebar, saved filters,
  layout choices and session tab order start empty. You stay signed in.
- **mkcert's root key is powerful.** `mkcert -install` adds a root certificate
  authority to your system and browser trust stores. Its private key, in
  `mkcert -CAROOT`, can sign a certificate for any site, so never share it.
- **The certificate expires** in about two years. When the server won't start
  because of it, run the last command again and restart.
- **Some tools need mkcert's root.** Node.js programs, including Claude Code,
  use their own list of trusted certificates instead of the system's; see
  [Tidewave over HTTPS](#tidewave-over-https). `curl` on some systems needs
  `--cacert "$(mkcert -CAROOT)/rootCA.pem"`.

### Tidewave over HTTPS

[Tidewave](https://tidewave.ai) serves its MCP endpoint from the minions
server at `/tidewave/mcp`, so once minions serves HTTPS, an agent pointed at
`http://localhost:4107/tidewave/mcp` can no longer reach it. For Claude Code:

1. Point the MCP server at the HTTPS address:

   ```sh
   claude mcp remove tidewave -s local
   claude mcp add --transport http -s local tidewave https://localhost:4107/tidewave/mcp
   ```

2. Make Claude Code trust mkcert's root. Add this to your shell profile
   (`~/.zshrc` or `~/.bashrc`) so every new shell gets it:

   ```sh
   export NODE_EXTRA_CA_CERTS="$(mkcert -CAROOT)/rootCA.pem"
   ```

   Node reads it only when a process starts, so restart Claude Code after
   adding it. Claude sessions that minions starts don't read your shell
   profile: they get the environment of minions' own tmux server, which keeps
   the environment of the minions server that started it. Restart minions from
   a shell that has the variable, then end every minions session (or run
   `tmux -L minions-<hash> kill-server`, using the socket name described in
   [How minions uses tmux](docs/user-guide.md#how-minions-uses-tmux)) so the
   next session starts a new tmux server.

3. Run `claude mcp get tidewave` and check that it says **Connected**.

Don't use `NODE_TLS_REJECT_UNAUTHORIZED=0` instead: it turns off certificate
checking for every connection Claude Code makes, not just this one.

To go back to HTTP, delete the certificate files and point the MCP server at
`http://localhost:4107/tidewave/mcp` again.

## Development

Run these before committing:

```sh
mix precommit             # Elixir and JavaScript checks (see below)
mix ash.codegen --check   # no pending Ash migrations or generated code
```

Always check the JavaScript too, not just the Elixir. `mix precommit` does this:
besides scanning for secrets and compiling, formatting and testing the Elixir
code, it typechecks the frontend, checks its formatting, runs the JavaScript
tests and builds the assets. To run only the JavaScript checks:

```sh
cd assets
npx tsc --noEmit                 # typecheck
npx prettier --check js css      # formatting
npm run test:js                  # all JavaScript tests
cd .. && mix esbuild minions     # build the assets
```

Add each new JavaScript test file to the `test:js` script in
`assets/package.json`, or it will not run.

The secret scan covers tracked and new files, but not ones Git ignores. Run it
alone with `scripts/scan_secrets.sh`. If it reports a made-up test value, add the
value's fingerprint to `.betterleaksignore`. Never do that for a real secret:
remove it and replace the credential.

Use `mix ash.migrate` (not `mix ecto.migrate`) for migrations. `AGENTS.md` has
the coding conventions for this repository.

### Updating AGENTS.md

Most of `AGENTS.md` is generated from the usage rules that dependencies ship
(Phoenix, Ash, and so on). The `usage_rules` function in `mix.exs` lists which
packages are included. Regenerate the file after updating dependencies or
changing that list:

```sh
mix usage_rules.sync --yes     # rewrite AGENTS.md from the installed dependencies
mix usage_rules.sync --check   # exits 1 if AGENTS.md is out of date, without writing
```

The sync only rewrites the part between the `<!-- usage-rules-start -->` and
`<!-- usage-rules-end -->` comments. Write project-specific guidelines above
that block; edits inside it are overwritten.

### Known dependency advisories

Dependency audits (`mix hex.audit`, and `npm audit` in `assets`) flag three
vulnerable packages. None affects this app as configured, and none has a fix it
can use yet:

- **assent 0.2.13**: [EEF-CVE-2026-117656](https://osv.dev/vulnerability/EEF-CVE-2026-117656)
  (critical), unverified Sign in with Apple callback parameters can override
  the verified ID token's claims. The app signs in with username and password
  only (`lib/minions/accounts/user.ex`), not Apple. assent comes in through
  `ash_authentication`, whose latest release still requires assent 0.2.x; the
  fix is in assent 0.4.0. Upgrade once `ash_authentication` allows it.
- **cloak 1.1.4**: [EEF-CVE-2026-95105](https://osv.dev/vulnerability/EEF-CVE-2026-95105)
  (high), the AES-CTR cipher doesn't authenticate ciphertext, so it can be
  forged by flipping bits. The vault uses AES-GCM (`lib/minions/vault.ex`),
  which does. No fixed cloak release exists yet.
- **quill 2.0.3**: [CVE-2025-15056](https://github.com/advisories/GHSA-v3m3-f69x-jf25)
  (low), cross-site scripting through its HTML export, which also runs when
  someone copies or cuts text in an editor. Quill's formula and video embeds put
  their values into that HTML unescaped, and none of the app's editors allow
  either embed (see `formats` in each `new Quill` call). 2.0.3 is the latest
  release; `npm audit` only offers a downgrade to 2.0.2.

These would matter if the app added Apple sign-in, switched the vault to
AES-CTR, or allowed formulas or videos in an editor.

## Why

The [ultimate goal of minions](https://terrislinenbach.medium.com/teaching-codex-to-run-my-development-workflow-48bf26412963) is for it to be used by an AI software development manager. Humans should use more of their time to talk to other humans and discover novel ways to improve their lives.
