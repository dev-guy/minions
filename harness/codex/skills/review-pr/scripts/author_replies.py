#!/usr/bin/env python3
"""Make sure a second review accounts for everything the author said about the first.

  author_replies.py start FEEDBACK LEDGER   list the replies to fill in
  author_replies.py check FEEDBACK LEDGER   fail unless each one is filled in and nothing has changed
"""

import argparse
import hashlib
import json
import os
import sys

OUTCOMES = {"fixed", "declined", "moved", "question", "disputed"}


class Unaccounted(Exception):
    pass


def same(a, b):
    return bool(a and b) and a.casefold() == b.casefold()


def fingerprint(feedback):
    """Changes when the pull request does, but not just because it was collected again."""
    content = {key: value for key, value in feedback.items() if key != "collected_at"}
    return hashlib.sha256(json.dumps(content, sort_keys=True).encode()).hexdigest()


def my_reviews(feedback):
    """My real reviews, oldest first. Replying to a comment also creates one, but an empty one."""
    with_comments = {i.get("review") for i in feedback["items"] if i["kind"] == "inline" and not i.get("reply_to")}
    mine = [
        i
        for i in feedback["items"]
        if i["kind"] == "review"
        and i["created"]
        and same(i["author"], feedback["viewer"])
        and (i["body"].strip() or i.get("state") in ("APPROVED", "CHANGES_REQUESTED") or i["id"] in with_comments)
    ]
    return sorted(mine, key=lambda i: i["created"])


def replies(feedback):
    """What the author wrote since my first review, plus every answer to one of my comments."""
    reviews = my_reviews(feedback)
    if not reviews:
        return []
    author, viewer, since = feedback["pr"]["author"], feedback["viewer"], reviews[0]["created"]
    my_comments = {i["id"] for i in feedback["items"] if i["kind"] == "inline" and same(i["author"], viewer)}
    found = []
    for i in feedback["items"]:
        if not same(i["author"], author) or not i["body"].strip():
            continue
        answers_me = i.get("reply_to") in my_comments
        if same(author, viewer) and i["kind"] != "discussion" and not answers_me:
            continue  # reviewing my own pull request: these are my findings, not replies
        if answers_me or max(i["created"] or "", i["updated"] or "") >= since:
            found.append(i)
    return found


def start(feedback):
    if feedback.get("complete") is not True:
        raise Unaccounted("the feedback file is incomplete")
    reviews = my_reviews(feedback)
    return {
        "fingerprint": fingerprint(feedback),
        "head": feedback["pr"]["head"],
        "last_reviewed": reviews[-1].get("commit") if reviews else None,
        "replies": [{"id": i["id"], "url": i["url"], "findings": {}, "note": ""} for i in replies(feedback)],
    }


def check(feedback, ledger):
    expected = start(feedback)
    if ledger.get("fingerprint") != expected["fingerprint"]:
        raise Unaccounted("the pull request changed since this list was made; start again")
    rows = ledger.get("replies") or []
    ids, wanted = [row.get("id") for row in rows], [row["id"] for row in expected["replies"]]
    if sorted(map(str, ids)) != sorted(wanted):
        raise Unaccounted(f"expected replies {wanted}, found {ids}")
    for row in rows:
        findings, note = row.get("findings"), row.get("note")
        if not isinstance(note, str) or not note.strip():
            raise Unaccounted(f"{row['id']} has no note")
        if not isinstance(findings, dict):
            raise Unaccounted(f"{row['id']}: findings must map finding IDs to outcomes")
        if wrong := set(map(str, findings.values())) - OUTCOMES:
            raise Unaccounted(f"{row['id']}: unknown outcome {sorted(wrong)}; use {sorted(OUTCOMES)}")
    linked = sum(bool(row["findings"]) for row in rows)
    return {"replies": len(rows), "about_findings": linked, "unrelated": len(rows) - linked}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("action", choices=["start", "check"])
    parser.add_argument("feedback")
    parser.add_argument("ledger")
    args = parser.parse_args()
    try:
        with open(args.feedback, encoding="utf-8") as file:
            feedback = json.load(file)
        if args.action == "start":
            ledger = start(feedback)
            handle = os.open(args.ledger, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(handle, "w", encoding="utf-8") as file:
                json.dump(ledger, file, indent=2)
            print(json.dumps({"replies": len(ledger["replies"]), "last_reviewed": ledger["last_reviewed"]}))
        else:
            with open(args.ledger, encoding="utf-8") as file:
                print(json.dumps(check(feedback, json.load(file))))
    except (Unaccounted, OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        sys.exit(f"Not accounted for: {error}")


if __name__ == "__main__":
    main()
