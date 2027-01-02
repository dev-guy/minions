# Working in Codex

The skills say what to do. This file says which Codex feature does it.

| To | Use |
|---|---|
| Run another skill | Find it in the skill catalog, read its `SKILL.md`, and follow it |
| Ask the user | The user-input tool, when this mode allows it. Otherwise end your turn with numbered choices |
| Start a worker | A subagent with `fork_turns: "none"` and the current model settings |
| Start a named reviewer | A subagent told to read `agents/<name>.md` in this plugin, plus the guide skill that file names |
| Continue a worker | Send a message to the same subagent |
| Wait in the background | A background command. Check on it between short waits, and keep the turn open |
| Reach Linear or Slack | The connected tools. Find them by what they do and read their inputs before calling |

Some question tools return before the user has answered. That return is not an answer: keep waiting.

Paths in a skill are relative to the file that names them. Subagents can't resolve those, so give them
absolute paths.
