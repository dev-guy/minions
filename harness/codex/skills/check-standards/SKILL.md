---
name: check-standards
description: "Checks a diff against the repository's own written rules and established conventions, plus a short list of common slips. Use for a consistency pass over new or rewritten code."
---

# Check standards

Check that new code follows the repository's rules. This is a consistency pass; design and
correctness belong to other reviews.

## 1. Collect the rules

In order of authority:

1. The repository's instruction files and the guides they point to, for the paths that changed
2. Linter, formatter, type checker, and editor configuration
3. What nearby code consistently does. Look at several files; one example isn't a convention

Don't report anything an automated check in the repository already enforces. Never bring in a rule from
another project.

## 2. Compare the added lines

Only judge lines the change adds or rewrites. For each departure, name the rule and where it is
written, or point to the code that shows the convention.

These slips are worth a look even when no rule mentions them:

- **Leftovers:** debugging output, commented-out code, unused names, a TODO with no owner
- **Reinvention:** a helper, component, constant, or type the repository already has
- **Unexplained values:** a number or string whose meaning isn't clear where it's used
- **Hand-edited generated files:** change the source and regenerate instead
- **Text for users:** hard-coded where the repository translates, or missing from some locale files
- **Design values:** raw colors or sizes where the repository defines tokens
- **Released resources:** a listener, timer, stream, or handle that isn't closed on every path
- **Type escapes:** a cast or suppression that hides a mismatch instead of fixing it

## 3. Report

Group the findings by rule, not by file, so a repeated slip is one finding with several locations.
Give each the rule, its source, the locations, and the fix. End with the rules you checked and any you
couldn't find.
