import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import count_changes

SCRIPT = Path(count_changes.__file__).resolve()


class Summary(unittest.TestCase):
    def test_limits_apply_only_above_the_threshold(self):
        at = count_changes.summarize([("a.py", 5000, 0)])
        over = count_changes.summarize([("a.py", 5000, 1)])
        self.assertEqual((at["warn"], at["auto_reject"]), (True, False))
        self.assertTrue(over["auto_reject"])

    def test_generated_lockfile_and_binary_files_are_left_out(self):
        result = count_changes.summarize(
            [("src/a.py", 3, 2), ("web/yarn.lock", 900, 0), ("dist/x.js", 9, 9), ("logo.png", None, None)]
        )
        self.assertEqual(result["reviewable_lines"], 5)
        self.assertEqual([e["reason"] for e in result["excluded"]], ["lockfile", "build output", "binary"])

    def test_rename_uses_the_new_path(self):
        rows = list(count_changes.parse_numstat("2\t1\t\0old.py\0new.py\0" + "4\t0\tb.py\0"))
        self.assertEqual(rows, [("new.py", 2, 1), ("b.py", 4, 0)])


class RealRepository(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.git("init", "-q")
        (self.root / "a.txt").write_text("one\n")
        (self.root / ".gitattributes").write_text("schema.sql linguist-generated\n")
        self.commit()

    def git(self, *args):
        config = ["-c", "user.name=T", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"]
        subprocess.run(["git", *config, *args], cwd=self.root, check=True, capture_output=True)

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "x")

    def run_script(self, *args, folder=None):
        return subprocess.run(
            [sys.executable, "-B", str(SCRIPT), *args], cwd=folder or self.root, capture_output=True, text=True
        )

    def test_commit_range_honors_gitattributes(self):
        (self.root / "a.txt").write_text("one\ntwo\n")
        (self.root / "schema.sql").write_text("x\n" * 50)
        self.commit()
        result = json.loads(self.run_script("HEAD~1...HEAD").stdout)
        self.assertEqual(result["reviewable_lines"], 1)
        self.assertEqual(result["excluded"], [{"path": "schema.sql", "reason": "generated"}])

    def test_worktree_counts_edits_and_untracked_files_from_a_subfolder(self):
        (self.root / "a.txt").write_text("one\ntwo\n")
        (self.root / "sub").mkdir()
        (self.root / "sub" / "new.py").write_text("1\n2\n3\n")
        result = json.loads(self.run_script("--worktree", "HEAD", folder=self.root / "sub").stdout)
        self.assertEqual(result["reviewable_lines"], 4)
        self.assertEqual(result["by_directory"], {"sub": 3, ".": 1})

    def test_bad_range_fails_instead_of_passing(self):
        done = self.run_script("nope...HEAD")
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual(done.stdout, "")


if __name__ == "__main__":
    unittest.main()
