#!/bin/sh
# Scans tracked and new files for secrets, skipping anything Git ignores.
# Known test values are listed by fingerprint in .betterleaksignore.
set -eu
cd "$(dirname "$0")/.."

if ! command -v betterleaks >/dev/null 2>&1; then
  echo "betterleaks is not installed. See \"Installing Betterleaks\" in README.md." >&2
  exit 1
fi

# Git still lists files deleted from disk, and betterleaks rejects missing paths.
git ls-files -z --cached --others --exclude-standard |
  xargs -0 sh -c 'for file; do if [ -e "$file" ]; then printf "%s\0" "$file"; fi; done' _ |
  xargs -0 betterleaks fs --redact --no-banner --log-level=warn --ignore-file=.betterleaksignore
echo "No secrets found."
