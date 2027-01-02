#!/usr/bin/env python3
"""Wait until every expected review of a pull request has arrived.

The last line is ALL_IN (exit 0), TIMED_OUT (exit 1), or FAILED (exit 2).
"""

import argparse
import json
import re
import subprocess
import sys
import time
from datetime import datetime, timezone

CODERABBIT = "CodeRabbit"
MAX_FAILURES = 5


class ReadFailed(Exception):
    pass


def gh(path, pages=False):
    command = ["gh", "api", path, *(["--paginate", "--slurp"] if pages else [])]
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=60, check=False)
        if done.returncode:
            raise ReadFailed(done.stderr.strip() or "gh failed")
        return json.loads(done.stdout)
    except (OSError, subprocess.TimeoutExpired, ValueError) as error:
        raise ReadFailed(str(error)) from error


def finished_reviewers(repo, pr, since, waiting):
    """Reviewers with a real review after `since`. A reply to a comment creates an empty one."""
    done = set()
    for page in gh(f"repos/{repo}/pulls/{pr}/reviews?per_page=100", pages=True):
        for review in page:
            login = ((review.get("user") or {}).get("login") or "").casefold()
            real = review.get("state") in ("APPROVED", "CHANGES_REQUESTED") or (review.get("body") or "").strip()
            if login in waiting and real and (review.get("submitted_at") or "") > since:
                done.add(login)
    return done


def coderabbit_result(repo, sha):
    """CodeRabbit reports a commit status, a check run, or both. Returns its outcome, or None."""
    for status in gh(f"repos/{repo}/commits/{sha}/status?per_page=100").get("statuses", []):
        if status.get("context") == CODERABBIT and status.get("state") != "pending":
            return status.get("description") or status["state"]
    runs = gh(f"repos/{repo}/commits/{sha}/check-runs?check_name={CODERABBIT}").get("check_runs", [])
    latest = max(runs, key=lambda run: run.get("started_at") or "", default=None)
    if latest and latest.get("status") == "completed":
        return (latest.get("output") or {}).get("title") or latest.get("conclusion")
    return None


def wait(repo, pr, since, reviewers, sha, deadline, interval):
    waiting = {login.casefold(): login for login in reviewers}
    failures = 0

    def names():
        return ", ".join([*waiting.values(), *([CODERABBIT] if sha else [])])

    print(f"WAITING until={int(deadline)} for: {names()}", flush=True)
    while True:
        try:
            if waiting:
                for login in finished_reviewers(repo, pr, since, waiting):
                    print(f"Review from {waiting.pop(login)}", flush=True)
            if sha and (result := coderabbit_result(repo, sha)):
                print(f"{CODERABBIT} finished: {result}", flush=True)
                sha = None
            failures = 0
        except ReadFailed as error:
            failures += 1
            print(f"Couldn't read GitHub ({failures} of {MAX_FAILURES}): {error}", file=sys.stderr, flush=True)
            if failures == MAX_FAILURES:
                print(f"FAILED waiting for: {names()}")
                return 2
        if not waiting and not sha:
            print("ALL_IN")
            return 0
        left = deadline - time.time()
        if left <= 0:
            print(f"TIMED_OUT waiting for: {names()}")
            return 1
        time.sleep(min(interval, left))


def matching(pattern, meaning):
    def parse(value):
        if not re.fullmatch(pattern, value):
            raise argparse.ArgumentTypeError(f"expected {meaning}")
        return value

    return parse


def utc_time(value):
    try:
        return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except ValueError as error:
        raise argparse.ArgumentTypeError("expected a UTC time such as 2026-01-31T09:00:00Z") from error


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--repo", required=True, type=matching(r"[\w.-]+/[\w.-]+", "owner/name"))
    parser.add_argument("--pr", required=True, type=matching(r"[1-9]\d*", "a number"))
    parser.add_argument("--since", required=True, type=utc_time, help="when the reviews were requested")
    parser.add_argument("--reviewer", action="append", default=[], metavar="LOGIN")
    parser.add_argument("--coderabbit", metavar="SHA", type=matching(r"[0-9a-f]{40}", "a full commit SHA"))
    parser.add_argument("--minutes", type=float, default=90)
    parser.add_argument("--until", type=float, metavar="EPOCH", help="resume an earlier wait")
    parser.add_argument("--interval", type=float, default=60, help="seconds between checks")
    args = parser.parse_args()
    if not args.reviewer and not args.coderabbit:
        parser.error("nothing to wait for: pass --reviewer or --coderabbit")
    deadline = args.until or time.time() + args.minutes * 60
    return wait(args.repo, args.pr, args.since, args.reviewer, args.coderabbit, deadline, args.interval)


if __name__ == "__main__":
    sys.exit(main())
