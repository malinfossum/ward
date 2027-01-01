# Ward

Ward is the shared CI, security and accessibility standard for all my repos: **one workflow to call**, **one required check** and **safe updates that merge on their own**.

Each repo calls one workflow here. It runs the checks that fit the repo's stack and reports a single result, `ward / gate`, so a red check always blocks a merge.

---

## Quick start

Copy [`templates/ward.yml`](templates/ward.yml) to `.github/workflows/ward.yml` in your repo and set the inputs for the folders that hold each stack:

```yaml
jobs:
  ward:
    uses: malinfossum/ward/.github/workflows/ci.yml@v1
    with:
      node: "."
      dotnet: ""
```

For the whole standard, [`tools/apply.mjs`](tools/apply.mjs) detects the stacks, writes the caller, the Dependabot config and `Directory.Build.props`, and adds missing npm scripts. It then applies the settings, the ruleset and auto-merge, and shows each change before making it: [docs/apply.md](docs/apply.md). In my own setup, the `ward` skill in loadout clones this repo at `v1` and runs it.

---

## Modules

| Module | What it checks | Input |
|--------|----------------|-------|
| identity | Who made each commit, and that none carries AI attribution | always on |
| node | The npm scripts a repo defines, from `lint` to `test:a11y` | `node`, `a11y` |
| dotnet | Build with warnings as errors, format, tests, EF Core migrations | `dotnet`, `dotnet-ef-project` |
| powershell | Pester 5 tests under PowerShell 7 on Windows | `powershell` |

What each module runs and when it fails: [docs/modules.md](docs/modules.md)

---

## What else is in the standard

- **Updates:** Dependabot, with auto-merge for patch and minor updates, majors of development dependencies and Ward's own releases, in npm, NuGet and GitHub Actions. Other ecosystems, such as pip and Docker, wait for review, and so do third-party actions and runtime-bound .NET packages.
- **Security:** secret scanning with push protection, private vulnerability reporting, and CodeQL on every pull request, forks included.
- **Settings:** a ruleset on `main`, and merged branches deleted on their own.
- **Public face:** a reusable workflow that checks a repo's public face against its README ([docs/repo-hygiene.md](docs/repo-hygiene.md)).
- **Weekly audit:** a sweep of every repo I own each Monday for settings and callers that have drifted ([docs/repo-audit.md](docs/repo-audit.md)).
- **Canary:** a run of the published `@v1` as a consumer would, every Monday and after every release. It also watches that the audit keeps running.

---

## Stack

GitHub Actions reusable workflows · Node 26 scripts with no dependencies · `node:test`, Pester, xUnit fixtures, Biome

---

## Development

Tests, folder layout and the rules for pinning releases: [docs/development.md](docs/development.md)

---

## Links

- [Project note](docs/project-note.md): what Ward is for, how it is built and where it stands
- [Design spec](docs/specs/2026-09-25-ci-standard-design.md): the full standard
- [Report an issue](https://github.com/malinfossum/ward/issues)

## License

MIT, see [LICENSE](LICENSE).
