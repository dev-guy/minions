# Working in Antigravity

The skills say what to do. This file says which Antigravity tool does it.

| To | Use |
|---|---|
| Run another skill | Find it in the skill list, read its `SKILL.md`, and follow it |
| Ask the user | `ask_question`, with the recommended choice first. Use plain chat when the answer is free text |
| Start a worker | `invoke_subagent` with a general-purpose agent. Give it a fresh task, not this conversation |
| Start a named reviewer | `invoke_subagent` with its name, such as `api-reviewer`. It loads its own guide skill |
| Continue a worker | `send_message` to the same subagent |
| Wait in the background | `run_command` in the background, and `manage_task` to check on it. Keep the turn open |
| Reach Linear or Slack | The connected MCP tools. Find them by what they do and read their inputs before calling |

Subagents can't ask the user anything. Have them return the question, and ask it yourself.

Paths in a skill are relative to the file that names them. Subagents can't resolve those, so give them
absolute paths.
