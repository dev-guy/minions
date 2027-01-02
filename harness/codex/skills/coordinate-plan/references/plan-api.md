# Plan API

Minions serves plans as JSON, only to this machine. The token is in `MINIONS_TOKEN`. Never print it, save it, or ask
for it in chat. If it's missing or refused (401), the user creates one in **Settings → API Keys**. If
minions started this session, they also tick **Agent access token** on the skill in **Settings → Skills** and start
the skill again, choosing the token in the launch form. Otherwise they restart you with `MINIONS_TOKEN` set to it.

```sh
api=http://localhost:4107/api/plans
auth="Authorization: Bearer $MINIONS_TOKEN"
json="Content-Type: application/json"

curl -sS -H "$auth" $api           # active plans
curl -sS -H "$auth" $api/$PLAN     # one plan, with its queue in order as `items`
```

Errors look like `{"error": {"code", "message"}}`: 404 for an unknown plan or item, 409 when someone else holds the
item, 422 for a bad request.

## An item

| Field | Meaning |
|---|---|
| `id` | Use it in the calls below |
| `state`, `reason` | `ready`, `waiting`, or `done`, and why |
| `checkout`, `checkout_status` | `reserved`, `planned`, `in_use`, `unavailable`, `other_repository`, or null |
| `work_item` | Branch, `status`, `testing`, `next_step`, `deployed_to`. Null before there is one |
| `prerequisites` | What it waits for. `clears_on` says what clears each one, `met` whether it has, and `cleared` whether a person did it by hand |
| `prerequisites_checked` | If false, an empty list proves nothing |
| `suggestions` | Possible missing prerequisites: `blocked_by` from Linear, `mentioned` from the ticket's text |
| `claim` | `holder` and `expires_at`, or null |
| `evidence` | The latest test in each environment. `current` is false if the pull request has moved on, and null if there's no pull request |

## Claims

```sh
# take or renew, for 1 to 240 minutes
curl -sS -H "$auth" -H "$json" $api/$PLAN/items/$ITEM/claim \
  -d '{"holder":"'"$HOLDER"'","minutes":30}'

# release
curl -sS -X DELETE -H "$auth" -H "$json" $api/$PLAN/items/$ITEM/claim \
  -d '{"holder":"'"$HOLDER"'"}'
```

- Make up one `HOLDER` per run, such as `coordinator-` plus the time and a few random letters. Two runs with the same
  name look like one.
- A claim covers that ticket's work in that repository, in every plan.
- If one claim of several is refused, release the ones you just took.
- Renew well before it runs out, and before each action. If that's refused, stop.
- On a 409, report who holds it. Don't use their name or release their claim.
- Claims only stop coordinators that also claim.

## Evidence

```sh
curl -sS -H "$auth" -H "$json" $api/$PLAN/items/$ITEM/evidence -d '{
  "commit": "<full commit>", "environment": "local", "result": "passed",
  "summary": "What you expected and what you saw", "links": ["https://..."]}'
```

- Record failures too. `result` is `passed` or `failed`. An unfinished test is neither, so just report it.
- `environment` is where the changed code ran: `local` or `beta`. Local code using beta services is `local`; say so in
  the summary.
- The item needs a work item. The summary can be up to 2,000 characters, with up to 10 links.
- Leave out secrets and personal details.
- Compare the commit with the checkout as well; `current` only knows about the pull request.

Evidence doesn't change the item's status, and the API can't clear prerequisites or confirm deployments.
