# Development

How to test and release Ward. What it does is in the [README](../README.md).

## Commands

```bash
npm install
npm test
npm run lint
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests, offline |
| `npm run test:fixtures` | Runs the scripts against good and broken fixtures. Needs the .NET 10 SDK and PowerShell 7 |
| `npm run test:pins` | Checks that template pins sit on release tags. Run `git fetch --tags` first |
| `npm run lint` | Biome |

## Pinning releases

The caller template pins Ward's `codeql` and `automerge` jobs to the commit of a `vX.Y.Z` tag, never to the last commit that touched a file. On any other commit, Dependabot tracks `main` instead of moving from tag to tag.

- **The template lags one release behind.** A release PR cannot name its own merge commit, so it leaves the pins on the previous release. The next change to the template moves them up. `apply.mjs` pins a new caller to the release it runs from either way.
- **The format is fixed.** Each pin reads `@<sha> # vX.Y.Z` with nothing after it, and names the newest release on that commit.
- **The check is local.** `npm run test:pins` compares the pins with the tags in the checkout and makes no network call. A tag missing locally fails the check instead of passing it. The fixtures job runs it on a checkout with every tag from GitHub.

## Publishing the accessibility package

These steps are for every version after the first. The first one goes out from my machine, as [the design spec](specs/2026-12-01-a11y-package-design.md#release) says.

1. Merge the new version in `packages/a11y/package.json` to `main`.
2. Start it with `gh workflow run publish-a11y.yml --ref main`. It runs the whole contract, packs the tarball and stages the version on npm.
3. On npmjs.com, compare the staged version's shasum with the one in the run's summary and read its file list, then approve it with 2FA. Nothing is public before that.

## Folder layout

| Path | What |
|---|---|
| `.github/workflows/` | `ci.yml` (entry point), `codeql.yml`, `dependabot-automerge.yml`, `repo-hygiene.yml`, the weekly `repo-audit.yml` and `canary.yml`, `publish-a11y.yml` (stages the accessibility package), and Ward's own `ward.yml` |
| `stacks.json` | Which files mean which module, and the dated `exceptions` for modules a repo keeps off on purpose. Read by the audit and the `ward` skill |
| `tools/` | The scripts each job runs, `watchdog.mjs`, `apply.mjs` (puts a repo on the standard, [docs](apply.md)), and their unit tests |
| `templates/` | What a repo copies: caller, Dependabot config, rulesets, `Directory.Build.props` |
| `packages/a11y/` | The accessibility package, in progress and not published |
| `fixtures/`, `tests/` | Known-good and known-broken projects (the C# ones are xUnit, the PowerShell ones Pester) and the tests that run them |
| `docs/` | This page, the modules, the project note, the audit and hygiene docs, the spec and the plans |
