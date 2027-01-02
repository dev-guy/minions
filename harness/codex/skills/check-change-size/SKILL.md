---
name: check-change-size
description: "Counts how many lines of a change a person would really have to review, and says stop when there are too many. Use before starting a review of a branch or pull request."
---

# Check change size

A review of a huge change looks complete and isn't. This check counts the lines that need human
attention and stops the review when there are too many.

## Run it

`scripts/count_changes.py` is in this skill's folder. Run it from the repository being reviewed:

```sh
python3 <this skill's folder>/scripts/count_changes.py <base>...<head>
python3 <this skill's folder>/scripts/count_changes.py --worktree <base>
```

Use the first form for commits. Use the second to include staged, unstaged, and untracked work; `<base>`
is the commit to compare with. With no range from the caller, use the merge base of the default branch
and `HEAD`.

It leaves out lockfiles, build output, vendored and generated files, snapshots, binary files, and pure
renames, and lists what it left out. Files marked `linguist-generated` or `linguist-vendored` in
`.gitattributes` are left out too. If it missed something the repository generates, pass
`--exclude '<glob>'` and say that you did.

## Act on the result

It prints JSON:

| Field | Meaning |
|---|---|
| `reviewable_lines` | Added plus removed lines that need review |
| `files` | Files counted |
| `excluded` | Files left out, with the reason |
| `by_directory` | Counted lines per top-level folder |
| `warn` | More than 2,000 lines |
| `auto_reject` | More than 5,000 lines |

- **`auto_reject` is true:** stop. Give the line count and suggest a split. Go on only if the user chose
  `force`.
- **`warn` is true:** continue, and mention that coverage may be thinner.
- **The script fails:** report the error. Don't treat it as a pass.

## Suggest a split

Propose parts that can each be merged on their own and leave the product working. Start from
`by_directory`, then look for these seams: groundwork with no behavior change, a schema change before the
code that uses it, a mechanical rename or move, and independent features. Keep tests with the code they
cover. Give each part a one-line purpose and a rough size.

This check only reports to the caller. It never posts to GitHub, whatever mode the caller is in.
