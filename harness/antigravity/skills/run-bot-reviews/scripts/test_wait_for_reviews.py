import contextlib
import io
import unittest
from unittest.mock import patch

import wait_for_reviews as waiting

SINCE = "2026-01-02T00:00:00Z"
SHA = "a" * 40


def review(login="Rui", state="COMMENTED", body="Looks wrong", at="2026-01-02T00:05:00Z"):
    return {"user": {"login": login}, "state": state, "body": body, "submitted_at": at}


class Wait(unittest.TestCase):
    def run_wait(self, answers, reviewers=("rui",), sha=None, minutes=10):
        """`answers` holds one GitHub state per check: (reviews, status, check run), or an error."""
        clock = [0.0]
        checks = []

        def gh(path, pages=False):
            if "/reviews" in path or not reviewers and "/status" in path:
                checks.append(path)
            state = answers[min(len(checks), len(answers)) - 1]
            if isinstance(state, Exception):
                raise state
            reviews, status, run = state
            if "/reviews" in path:
                return [reviews]
            if "/status" in path:
                return {"statuses": [status] if status else []}
            return {"check_runs": [run] if run else []}

        out = io.StringIO()
        with (
            patch.object(waiting, "gh", gh),
            patch.object(waiting.time, "time", lambda: clock[0]),
            patch.object(waiting.time, "sleep", lambda s: clock.__setitem__(0, clock[0] + s)),
            contextlib.redirect_stdout(out),
            contextlib.redirect_stderr(io.StringIO()),
        ):
            code = waiting.wait("o/r", "1", SINCE, list(reviewers), sha, minutes * 60, 60)
        return code, out.getvalue().splitlines()[-1]

    def test_waits_for_a_later_review(self):
        self.assertEqual(self.run_wait([([], None, None), ([review()], None, None)]), (0, "ALL_IN"))

    def test_empty_replies_and_old_reviews_do_not_count(self):
        for not_yet in (review(body=""), review(at="2026-01-01T00:00:00Z"), review(login="sam")):
            with self.subTest(not_yet):
                self.assertEqual(self.run_wait([([not_yet], None, None)]), (1, "TIMED_OUT waiting for: rui"))

    def test_an_approval_needs_no_text(self):
        self.assertEqual(self.run_wait([([review(state="APPROVED", body="")], None, None)])[0], 0)

    def test_coderabbit_counts_by_status_or_check_run(self):
        pending = {"context": "CodeRabbit", "state": "pending"}
        passed = {"context": "CodeRabbit", "state": "success", "description": "Review completed"}
        run = {"status": "completed", "conclusion": "success", "started_at": "1"}
        for state in (([], passed, None), ([], None, run), ([], pending, run)):
            with self.subTest(state):
                self.assertEqual(self.run_wait([([], pending, None), state], reviewers=(), sha=SHA)[0], 0)
        self.assertEqual(self.run_wait([([], pending, None)], reviewers=(), sha=SHA)[0], 1)

    def test_a_brief_outage_is_survived_and_a_long_one_is_reported(self):
        down = waiting.ReadFailed("502")
        self.assertEqual(self.run_wait([down, down, ([review()], None, None)])[0], 0)
        self.assertEqual(self.run_wait([down]), (2, "FAILED waiting for: rui"))


if __name__ == "__main__":
    unittest.main()
