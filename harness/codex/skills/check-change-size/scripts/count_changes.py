#!/usr/bin/env python3
"""Count the lines of a change that need human review. Prints JSON."""

import argparse
import fnmatch
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

WARN_ABOVE = 2000
REJECT_ABOVE = 5000

LOCKFILES = {
    "Cargo.lock", "Gemfile.lock", "Pipfile.lock", "bun.lock", "composer.lock", "flake.lock",
    "go.sum", "mix.lock", "npm-shrinkwrap.json", "package-lock.json", "pnpm-lock.yaml",
    "poetry.lock", "uv.lock", "yarn.lock",
}
SKIPPED_FOLDERS = {
    "node_modules": "vendored", "vendor": "vendored", "third_party": "vendored",
    "dist": "build output", "build": "build output", "coverage": "build output",
    "__generated__": "generated", "generated": "generated", "__snapshots__": "snapshot",
}
SKIPPED_NAMES = {
    "*.min.js": "build output", "*.min.css": "build output", "*.map": "build output",
    "*.snap": "snapshot", "*.pb.go": "generated", "*_pb2.py": "generated",
    "*.gen.*": "generated", "*.generated.*": "generated",
}


def git(*args, stdin=None):
    done = subprocess.run(["git", *args], input=stdin, capture_output=True, check=False)
    if done.returncode:
        raise RuntimeError(done.stderr.decode(errors="replace").strip() or "git failed")
    return done.stdout.decode(errors="surrogateescape")


def parse_numstat(text):
    """Yield (path, added, removed) from `git diff --numstat -z`; None counts mean binary."""
    parts = iter(text.split("\0"))
    for part in parts:
        if not part:
            continue
        added, removed, path = part.split("\t", 2)
        if not path:  # a rename puts the old and new paths in the next two fields
            next(parts)
            path = next(parts)
        if added == "-":
            yield path, None, None
        else:
            yield path, int(added), int(removed)


def marked_paths(paths):
    """Paths that .gitattributes marks as generated or vendored."""
    if not paths:
        return {}
    names = {"linguist-generated": "generated", "linguist-vendored": "vendored"}
    out = git("check-attr", "-z", "--stdin", *names, stdin="\0".join(paths).encode(errors="surrogateescape"))
    fields = out.split("\0")
    found = {}
    for path, name, value in zip(fields[0::3], fields[1::3], fields[2::3]):
        if value in ("set", "true"):
            found[path] = names[name]
    return found


def skip_reason(path, globs):
    parts = path.split("/")
    if parts[-1] in LOCKFILES:
        return "lockfile"
    for folder in parts[:-1]:
        if folder in SKIPPED_FOLDERS:
            return SKIPPED_FOLDERS[folder]
    for pattern, reason in SKIPPED_NAMES.items():
        if fnmatch.fnmatch(parts[-1], pattern):
            return reason
    if any(fnmatch.fnmatch(path, glob) for glob in globs):
        return "excluded by caller"
    return None


def untracked(root):
    for path in git("ls-files", "--others", "--exclude-standard", "-z", "--full-name", ":/").split("\0"):
        file = Path(root, path)
        if not path or not file.is_file():
            continue
        data = file.read_bytes()
        yield (path, None, None) if b"\0" in data[:8000] else (path, len(data.splitlines()), 0)


def summarize(changes, globs=(), marked=None):
    marked = marked or {}
    counted, excluded, folders = 0, [], Counter()
    files = 0
    for path, added, removed in changes:
        reason = marked.get(path) or skip_reason(path, globs)
        if added is None:
            reason = reason or "binary"
        elif added + removed == 0:
            reason = reason or "no changed lines"
        if reason:
            excluded.append({"path": path, "reason": reason})
            continue
        lines = added + removed
        files += 1
        counted += lines
        folders[path.split("/")[0] if "/" in path else "."] += lines
    return {
        "reviewable_lines": counted,
        "files": files,
        "excluded": excluded,
        "by_directory": dict(folders.most_common()),
        "warn": counted > WARN_ABOVE,
        "auto_reject": counted > REJECT_ABOVE,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("range", help="<base>...<head>, or the base commit with --worktree")
    parser.add_argument("--worktree", action="store_true", help="include uncommitted and untracked work")
    parser.add_argument("--exclude", action="append", default=[], metavar="GLOB")
    args = parser.parse_args()
    if args.range.startswith("-"):
        parser.error("the range can't start with a dash")
    try:
        root = git("rev-parse", "--show-toplevel").rstrip("\n")
        changes = list(parse_numstat(git("diff", "--numstat", "-z", "-M", args.range, "--")))
        if args.worktree:
            changes += untracked(root)
        result = summarize(changes, args.exclude, marked_paths([path for path, *_ in changes]))
    except (RuntimeError, OSError) as error:
        sys.exit(f"count_changes: {error}")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
