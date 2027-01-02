# Private data

What must stay out of logs, error messages, analytics, addresses, and test files. The repository's own
policy, and any law it is subject to, comes first when it is stricter.

## What is private

- **About a person:** anything that identifies or describes someone, including contact details, dates of
  birth, account numbers, location, messages, uploaded files, and file names people chose
- **Credentials:** passwords, tokens, keys, cookies, and connection strings that contain them

A random internal ID is normally fine to log. It stops being fine if outsiders can turn it into a person.

## Where it escapes

| Place | What to look for |
|---|---|
| Logs and traces | Whole request, response, or user objects; raw errors from a database or another service |
| Analytics | Search text, page titles, and addresses with IDs or emails in them |
| Error responses | Input echoed back, stack traces, query text |
| Addresses | Email or token in a path or query string, which proxies and browsers record |
| API responses | Fields nobody asked for, added by returning a whole record |
| Tests and seeds | Copied production rows |
| Third parties | Fields sent to a service that doesn't need them |

## What to do instead

- Log the ID, the kind of event, a count, or a duration.
- Choose the fields to send. Don't send an object and try to remove the bad parts.
- Load only the columns this caller needs, for records this caller may see.
- Make test people obviously invented, using addresses at `example.com`.
- If a credential was committed, treat it as leaked: replace it, then clean up.

## How serious it is

Private data that already reaches a place it shouldn't is a release blocker, as is a way to read
someone else's records. Loading more than needed, with nothing exposed, is worth fixing but doesn't
block. A risk that depends on a future change is a note.
