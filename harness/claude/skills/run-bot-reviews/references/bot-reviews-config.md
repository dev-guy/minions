# Bot reviews config

Every link between repositories, channels, people, and bots lives in this file, never in the skill. Save a copy
as `~/.config/minions/bot-reviews.md`, outside any public repository, and replace the examples. To keep it
somewhere else, pass `config: <file>` or set `MINIONS_BOT_REVIEWS_CONFIG`.

## Channels

Where review requests go. The last column lists the repositories that use the channel by default.

| Channel | Channel ID | Repositories |
|---|---|---|
| `#code-reviews` | `C0000000000` | `example-org/web`, `example-org/api` |

## Reviewers

Each person's bot reviews on their behalf, so its review appears on GitHub under the person's login. Put `—`
if you don't have someone's Slack ID; they won't be messaged.

| Person | GitHub login | Slack ID | Bot | Bot's Slack ID |
|---|---|---|---|---|
| Example Person | `example-login` | `U0000000000` | example-review-bot | `U0000000001` |
