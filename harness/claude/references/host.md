# Working in Claude Code

The skills say what to do. This file says which Claude Code tool does it.

| To | Use |
|---|---|
| Run another skill | The Skill tool, with its full name, such as `minions:review-changes` |
| Ask the user | `AskUserQuestion`, with the recommended choice first. Use plain chat when the answer is free text |
| Start a worker | The Agent tool with `general-purpose`. Don't fork this conversation |
| Start a named reviewer | The Agent tool with its type, such as `minions:api-reviewer`. It loads its own guide skill |
| Continue a worker | `SendMessage` with its agent ID |
| Wait in the background | Bash with `run_in_background`; you are called back when it exits |
| Reach Linear or Slack | The connected MCP tools. Find them by what they do and read their inputs before calling |

Paths in a skill are relative to the file that names them. Workers can't resolve those, so give them
absolute paths.
