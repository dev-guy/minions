import json
import os
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import collect_feedback as feedback

URL = "https://github.com/example/app/pull/7"


def pull(head="abc", commits=1):
    return {"html_url": URL, "commits": commits, "user": {"login": "ana"}, "head": {"sha": head, "ref": "fix"}}


class Collect(unittest.TestCase):
    def collect(self, heads=("abc", "abc"), commits=1, broken=None, viewer="rui", url=URL):
        heads = iter(heads)
        self.paths = []

        def run(command, **_):
            path = command[2]
            self.paths.append(path)
            if broken and broken in path:
                return subprocess.CompletedProcess(command, 1, "", "403 Forbidden")
            if path == "user":
                data = {"login": viewer}
            elif path.endswith("/pulls/7"):
                data = pull(next(heads), commits)
            elif "/reviews" in path:
                self.assertIn("--paginate", command)
                one = {"id": 1, "user": {"login": "rui"}, "body": "Fix this", "submitted_at": "2026-01-01T00:00:00Z"}
                data = [[one], [{**one, "id": 2, "body": None}]]
            elif "/issues/" in path:
                data = [[{"id": 5, "user": None, "body": "From a deleted account"}]]
            elif "/commits" in path:
                data = [[{"sha": "abc", "commit": {"message": "Fix it"}}]]
            else:
                data = [[{"id": 4, "user": {"login": "ana"}, "body": "Done", "in_reply_to_id": 3}]]
            return subprocess.CompletedProcess(command, 0, json.dumps(data), "")

        with patch.object(feedback.subprocess, "run", side_effect=run):
            return feedback.collect(url)

    def test_every_page_and_kind_ends_up_in_one_list(self):
        data = self.collect()
        self.assertEqual([i["id"] for i in data["items"]], ["review:1", "review:2", "inline:4", "discussion:5"])
        self.assertEqual(data["items"][2]["reply_to"], "inline:3")
        self.assertIsNone(data["items"][3]["author"])
        self.assertEqual(data["pr"]["head"], "abc")

    def test_it_never_asks_for_checks(self):
        self.collect()
        self.assertFalse([p for p in self.paths if "check" in p or "status" in p])

    def test_problems_are_errors_not_empty_results(self):
        cases = {
            "pushed": {"heads": ("abc", "def")},
            "of 300 commits": {"commits": 300},
            "403": {"broken": "/reviews"},
            "signed in": {"viewer": None},
            "expected a link": {"url": "https://example.com/pull/7"},
        }
        for message, options in cases.items():
            with self.subTest(message), self.assertRaisesRegex(feedback.Incomplete, message):
                self.collect(**options)

    def test_saved_file_is_private(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "out.json")
            feedback.save(path, {"a": 1})
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)


if __name__ == "__main__":
    unittest.main()
