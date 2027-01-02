#!/usr/bin/env python3
"""Save a pull request's feedback and commits as JSON. Reads GitHub through `gh`; changes nothing."""

import argparse
import json
import os
import re
import subprocess
import sys
from datetime import datetime, timezone

PR_URL = re.compile(r"https://github\.com/([\w.-]+/[\w.-]+)/pull/(\d+)(?:[/?#].*)?")


class Incomplete(Exception):
    """The evidence can't be trusted to be complete."""


def gh(path, pages=False):
    command = ["gh", "api", path, *(["--paginate", "--slurp"] if pages else [])]
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=120, check=False)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise Incomplete(f"couldn't run gh: {error}") from error
    if done.returncode:
        raise Incomplete(f"GitHub refused {path}: {done.stderr.strip() or 'no reason given'}")
    data = json.loads(done.stdout)
    return [row for page in data for row in page] if pages else data


def who(person):
    return (person or {}).get("login")


def item(kind, row, **extra):
    return {
        "id": f"{kind}:{row['id']}",
        "kind": kind,
        "author": who(row.get("user")),
        "body": row.get("body") or "",
        "created": row.get("submitted_at") or row.get("created_at"),
        "updated": row.get("updated_at") or row.get("submitted_at"),
        "url": row.get("html_url"),
        **extra,
    }


def collect(url):
    match = PR_URL.fullmatch(url)
    if not match:
        raise Incomplete("expected a link like https://github.com/owner/repo/pull/1")
    repo, number = match.groups()
    pull = f"repos/{repo}/pulls/{number}"

    viewer = who(gh("user"))
    if not viewer:
        raise Incomplete("gh isn't signed in to a user account")
    before = gh(pull)
    reviews = gh(f"{pull}/reviews?per_page=100", pages=True)
    inline = gh(f"{pull}/comments?per_page=100", pages=True)
    discussion = gh(f"repos/{repo}/issues/{number}/comments?per_page=100", pages=True)
    commits = gh(f"{pull}/commits?per_page=100", pages=True)
    after = gh(pull)

    if before["head"]["sha"] != after["head"]["sha"]:
        raise Incomplete("someone pushed while this was running; run it again")
    if len(commits) != after["commits"]:
        raise Incomplete(f"GitHub returned {len(commits)} of {after['commits']} commits")

    items = [item("review", r, state=r.get("state"), commit=r.get("commit_id")) for r in reviews]
    items += [
        item(
            "inline",
            c,
            path=c.get("path"),
            commit=c.get("original_commit_id"),
            review=f"review:{c['pull_request_review_id']}" if c.get("pull_request_review_id") else None,
            reply_to=f"inline:{c['in_reply_to_id']}" if c.get("in_reply_to_id") else None,
        )
        for c in inline
    ]
    items += [item("discussion", c) for c in discussion]

    return {
        "complete": True,
        "collected_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "viewer": viewer,
        "pr": {
            "url": after["html_url"],
            "repository": repo,
            "title": after.get("title"),
            "body": after.get("body") or "",
            "state": after.get("state"),
            "author": who(after.get("user")),
            "branch": after["head"].get("ref"),
            "head": after["head"]["sha"],
        },
        "items": items,
        "commits": [
            {
                "sha": c["sha"],
                "url": c.get("html_url"),
                "message": c["commit"].get("message"),
                "author": who(c.get("author")),
                "committer": who(c.get("committer")),
                "date": (c["commit"].get("committer") or {}).get("date"),
            }
            for c in commits
        ],
    }


def save(path, data):
    """Write a file only this user can read; comments may be private."""
    handle = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(handle, "w", encoding="utf-8") as file:
        json.dump(data, file, indent=2, ensure_ascii=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="pull request link")
    parser.add_argument("output", help="where to save the JSON")
    args = parser.parse_args()
    try:
        data = collect(args.url)
        save(args.output, data)
    except (Incomplete, OSError, ValueError, KeyError, TypeError) as error:
        sys.exit(f"Incomplete: {error}")
    print(f"Saved {len(data['items'])} comments and reviews for {data['pr']['url']} as {data['viewer']}")


if __name__ == "__main__":
    main()
