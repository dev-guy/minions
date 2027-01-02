import copy
import unittest

import author_replies as replies


def item(id, author, day, body="text", **extra):
    time = f"2026-01-{day:02}T00:00:00Z"
    return {"id": id, "kind": id.split(":")[0], "author": author, "body": body, "created": time, "updated": time, "url": "u", **extra}


def feedback(viewer="rui"):
    return {
        "complete": True,
        "collected_at": "now",
        "viewer": viewer,
        "pr": {"author": "Ana", "head": "h2"},
        "items": [
            item("discussion:1", "ana", 1),
            item("review:2", viewer, 2, commit="h1"),
            item("inline:3", viewer, 2),
            item("inline:4", "ana", 3, reply_to="inline:3"),
            item("discussion:5", "ana", 3),
            item("discussion:6", "sam", 3),
            item("review:7", "ana", 3, body=""),
        ],
    }


def filled(data):
    ledger = replies.start(data)
    for row in ledger["replies"]:
        row["note"] = "read"
    ledger["replies"][0]["findings"] = {"F1": "fixed", "F2": "declined"}
    return ledger


class AuthorReplies(unittest.TestCase):
    def test_lists_only_what_the_author_said_after_my_review(self):
        ledger = replies.start(feedback())
        self.assertEqual([r["id"] for r in ledger["replies"]], ["inline:4", "discussion:5"])
        self.assertEqual(ledger["last_reviewed"], "h1")

    def test_my_reply_to_a_comment_is_not_a_review(self):
        data = feedback()
        data["items"].append(item("review:9", "rui", 6, body="", state="COMMENTED", commit="h2"))
        self.assertEqual(replies.start(data)["last_reviewed"], "h1")
        data["items"].append(item("inline:10", "rui", 6, review="review:9"))
        self.assertEqual(replies.start(data)["last_reviewed"], "h2")

    def test_an_old_comment_edited_later_counts(self):
        data = feedback()
        data["items"][0]["updated"] = "2026-01-04T00:00:00Z"
        self.assertIn("discussion:1", [r["id"] for r in replies.start(data)["replies"]])

    def test_nothing_to_answer_before_my_first_review(self):
        data = feedback()
        del data["items"][1]
        self.assertEqual(replies.start(data)["replies"], [])

    def test_reviewing_my_own_pull_request_skips_my_findings(self):
        self.assertEqual([r["id"] for r in replies.start(feedback("ana"))["replies"]], ["inline:4", "discussion:5"])

    def test_complete_ledger_passes_and_counts(self):
        data = feedback()
        self.assertEqual(replies.check(data, filled(data)), {"replies": 2, "about_findings": 1, "unrelated": 1})

    def test_collecting_again_without_changes_still_passes(self):
        data = feedback()
        ledger = filled(data)
        data["collected_at"] = "later"
        replies.check(data, ledger)

    def test_gaps_are_refused(self):
        data = feedback()
        changed = copy.deepcopy(data)
        changed["items"].append(item("discussion:8", "ana", 5))
        good = filled(data)
        missing, no_note, bad_outcome = (copy.deepcopy(good) for _ in range(3))
        missing["replies"].pop()
        no_note["replies"][1]["note"] = " "
        bad_outcome["replies"][0]["findings"] = {"F1": "maybe"}
        cases = {
            "changed since": (changed, good),
            "expected replies": (data, missing),
            "no note": (data, no_note),
            "unknown outcome": (data, bad_outcome),
            "incomplete": ({**data, "complete": False}, good),
        }
        for message, (evidence, ledger) in cases.items():
            with self.subTest(message), self.assertRaisesRegex(replies.Unaccounted, message):
                replies.check(evidence, ledger)


if __name__ == "__main__":
    unittest.main()
