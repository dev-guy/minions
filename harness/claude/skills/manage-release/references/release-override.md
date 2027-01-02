# Release file

Write one for each repository you release. The first of these that exists is used, by itself:

| Where | For |
|---|---|
| The file named by `$MINIONS_RELEASE_CONFIG` | Trying something out |
| `~/.config/minions/release/<owner>/<repo>.md` | You |
| `.minions/release.md` on the default branch | Your team |

## Already have a release skill?

This is the whole file:

```markdown
Use skill: my-plugin:my-release-skill
```

## Otherwise, describe the steps

Everything below is an example. Replace it, and delete what you don't use. Write `UNCONFIRMED` next to anything
you haven't checked, and `manage-release` will stop there instead of guessing.

```markdown
# Release

Tools: `gh`, signed in to github.com

## Create

- From: `main` or `release/*`
- Clean checkout needed: no
- Version: chosen by the workflow
- Defined in: `.github/workflows/release.yml`
- Run: `gh workflow run release.yml --ref <ref>`
- Time limit: 30 minutes
- Verify: `gh release view <version>` shows it, and its tag points to the planned commit

## Environment: beta

- Production: no
- Deploys: web and API
- Requires: nothing
- Defined in: `.github/workflows/deploy.yml`
- Run: `gh workflow run deploy.yml -f version=<version> -f environment=beta`
- Time limit: 30 minutes
- Verify: `curl -fsS https://beta.example.com/version` prints `<version>`

## Environment: production

- Production: yes
- Deploys: web and API
- Requires:
  - this version is running in beta
  - `curl -fsS https://example.com/health` succeeds
- Defined in: `.github/workflows/deploy.yml`
- Run: `gh workflow run deploy.yml -f version=<version> -f environment=production`
- Time limit: 45 minutes
- Verify: `curl -fsS https://example.com/version` prints `<version>`

## Other rules

- Ask before deploying to production on a Friday.
```

`<ref>` and `<version>` are filled in for you. **Requires** can also name a skill to run first and the result it
must give.
