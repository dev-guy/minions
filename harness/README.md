# minions skills

One plugin, `minions`, in three versions, and a file that adds its skills to minions:

- [`claude/`](claude/README.md): the Claude Code plugin
- [`codex/`](codex/README.md): the Codex plugin
- [`antigravity/`](antigravity/README.md): the Antigravity plugin
- [`minions-skills.json`](minions-skills.json): the launch forms, to import in **Settings → Skills**

All three have the same skills, named like `minions:implement-ticket`. What differs between the tools is in each
version's `references/host.md`. Skills share files in their plugin's `references/` and `agents/` folders, so
install the plugin rather than copying one skill.

## Install

This folder is a local marketplace for Claude Code and Codex. Antigravity installs its folder directly. From the
root of this repository:

### Claude Code

```sh
claude plugin marketplace add "$PWD/harness"
claude plugin install minions@minions-plugins
```

### Codex

```sh
codex plugin marketplace add "$PWD/harness"
codex plugin add minions@minions-plugins
```

### Antigravity

```sh
agy plugin install "$PWD/harness/antigravity"
```

## Add them to minions

In minions, open **Settings → Skills**, choose **Import…**, and pick `minions-skills.json` from this folder.

[The bundled skills](../docs/user-guide.md#the-bundled-skills) in the user guide covers both steps and the
setup some skills need.
