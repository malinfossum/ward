# Apply

`tools/apply.mjs` puts a repo on the Ward standard: the files it carries and the settings GitHub holds
for it. Every command prints what it would do and changes nothing until `--apply`. The `ward` skill in
loadout runs it for me; by hand it runs from a Ward clone at the released tag.

## Commands

| Command | What it reads | What `--apply` does |
|---|---|---|
| `files [--dir <repo>] [--repo <owner/name>]` | The tree, every `.csproj`, the caller, `dependabot.yml`, `Directory.Build.props`, `package.json`, and with `GITHUB_TOKEN` set whether the repo is private | Writes the caller, the Dependabot config and `Directory.Build.props` where they are missing (from a clone at a `vX.Y.Z` tag, the caller pins Ward's `codeql` and `automerge` jobs to that release's commit with the release as the version comment, so Dependabot moves them from tag to tag and auto-merge can trust the bump; a clone where only `v1` points at HEAD keeps the template's pins), adds the `codeql` job to a caller that has none (before `automerge:`, or at the end), and adds the npm scripts the module contract needs that are missing (`deploy:check` only for a wrangler setup; `typecheck` is `astro check` in an Astro repo, else runs `svelte-check --tsconfig ./tsconfig.json` in a Svelte repo (after `svelte-kit sync` in SvelteKit), `vue-tsc` in a Vue repo and `tsc` elsewhere, with `--build --force` when `tsconfig.json` is solution-style, `"files": []` with references and no `include`; beside a `type-check` script of the repo's own, a note offers `npm run type-check --` in its place for me to judge, since a reused script that checks nothing would pass the same, and `check` is never offered, a name too common to trust); a script it will not guess, such as `test`, or a Svelte `typecheck` on a solution-style root, is reported as `ask`. A `typecheck` that is exactly `tsc --noEmit` (what `files` wrote up to v1.10.0) is `drift` where it checks no files or skips `.vue`, `.svelte` or `.astro` files, and the detail names the checker to use, offering the repo's own `type-check` for me to judge; any other `typecheck` is the repo's own and kept. An existing caller has already settled the inputs it sets, so a tie among the files for one of them (two EF projects at one depth, say) is not a `stop`: the caller's value stands, `""` included. Its `node` folder stands without a tie too, when that folder holds a `package.json`: a root one that only holds tooling never gets the scripts meant for `web/`. A `package.json` with a UTF-8 BOM is read past it, and the BOM stays. `Directory.Build.props` is written only where the caller is new too: on a repo already on Ward it turns warnings into errors on a build that is green today, so a missing one is reported as `ask` and never written |
| `settings <owner/repo> [--dir <checkout>]` | Dependabot alerts and security updates, secret scanning and push protection, private vulnerability reporting (public repos that are not archived), `delete_branch_on_merge`, CodeQL default setup and the languages it scans, the caller's `codeql` job on the default branch or in `--dir`, and the tracked files that job will scan | Turns on what is off (so a merged PR's head branch is deleted on its own), and turns CodeQL default setup off once a caller with the `codeql` job is visible and covers every language default setup scans |
| `ruleset <owner/repo> [--no-codeql] [--bypass-admin]` | Classic protection, the branch rulesets, CodeQL's analyses of the default branch | Creates or updates the one branch ruleset from `templates/ruleset.json`, never looser than what the repo has: its own rule types, required checks and scanning tools stay, and where both set a value the stricter one wins. A ruleset that covers any other branch is a `stop`, and [what becomes of it](#a-ruleset-on-other-branches) is my choice by hand. Bypass actors go unless `--bypass-admin` asks for one |
| `automerge <owner/repo>` | The rules on the default branch and the merge methods they allow, `allow_auto_merge`, `allow_squash_merge`, open Dependabot PRs | Allows auto-merge and asks Dependabot to rebase each open PR; a `stop` where the gate isn't required or squash merging is off |
| `status <owner/repo>` | All of the above | Nothing; one line |

The order is the only safe one. On a repo that still runs CodeQL's default setup: `files --apply`
adds the `codeql` job to the caller, `settings --dir . --apply` turns default setup off, `status`
until it reads `default-setup=not-configured`, then I push the PR, so its own `codeql` run uploads
and satisfies the code-scanning rule. `--dir` has no default: run from a Ward clone, `.` would read
Ward's own caller, so a `--dir` whose origin is another repo is a `stop`. `ruleset` waits until
CodeQL has analyzed the default branch once, because a code-scanning rule before that blocks every
merge. `automerge` refuses until the default branch requires `ward / gate`, because auto-merge on a
repo without required checks merges every Dependabot PR at once. `settings` is safe at any time:
without a visible `codeql` job it leaves default setup on and says so.

Private vulnerability reporting puts the "Report a vulnerability" button on a repo's Security tab.
The security policy each repo inherits from its owner's `.github` repo (`malinfossum/.github` for
mine) sends reporters there, so `settings` turns it on wherever it reads off. GitHub offers it on
public repos only, so on a private repo it reads `n/a`: never read, never set, and never a `stop`.
A private reporting read that fails is a `note`, never a `stop`: the read needs only Metadata
(read), so it says nothing about the token, and the other settings still go through. An archived
repo is read-only: `status` reads private reporting there as `n/a` too, and every other command
stops before it plans anything (`files` can tell only with `GITHUB_TOKEN` set). An empty repo (no
commits yet, its tree answers 409) reads as one with no files: `status` and `settings` read it in
full, `ruleset` stops whatever the flags (its pull-request rule would refuse the first push), and
`automerge` stops until the ruleset is there.

CodeQL runs as the caller's `codeql` job, which calls Ward's `codeql.yml` at a pinned commit, and
GitHub refuses its uploads while default setup is on. Before it plans default setup off, `settings`
checks that every language default setup scans (`javascript` and `typescript` count as
`javascript-typescript`) is one `tools/codeql-languages.mjs` finds in the same tree; a language it
would lose is a `stop`, and so is default setup that does not list its languages. On a private repo
it prints a `note` to leave the job out: CodeQL there needs GitHub Advanced Security.

A private repo of my personal account is on GitHub Free, so it has no Advanced Security and no
rulesets. GitHub leaves `security_and_analysis` out of the repo's answer even for an admin token,
answers 403 on code scanning, and answers 403 "Upgrade to GitHub Pro" on rulesets and classic
protection. When the token reads `permissions.admin` true on such a repo, `settings` reads Dependabot
on its own and plans only Dependabot alerts, security updates and merged branches deleted, with a
`note` that secret scanning, push protection and CodeQL need GHAS and a ruleset needs GitHub Pro. A
missing `security_and_analysis` without admin stays a `stop`. `ruleset` on such a repo is a `stop`
that names GitHub Pro, so `automerge` refuses too: without a ruleset nothing requires `ward / gate`.
The auto-merge workflow reads that same 403 as a branch with no rules and leaves the PR for review,
so a private caller that keeps the `automerge` job runs green instead of red.
`files` with `GITHUB_TOKEN` set reads whether the repo (`--repo`, else the origin remote) is
private. A private repo's new caller gets a comment in place of the `codeql` job, a caller without
the job is kept rather than edited, and a `note` says why. The audit follows the same rule: a
private caller without the `codeql` job is not a `caller` finding. Without a token, or when GitHub
does not show the repo, `files` plans as for a public repo; a failed read adds a `note`.

The settings commands read `GITHUB_TOKEN`; locally that is `GITHUB_TOKEN=$(gh auth token)`, which
has admin on my repos and on both orgs. The token is never printed.

### A ruleset on other branches

Ward works with one branch ruleset, for the default branch alone. One that covers any other branch
(`~ALL`, `dev`, `release/*`) is a `stop`, and nothing is written. The stop names only those other
branches, so I read the ruleset on GitHub first: is it active, and do its include and exclude lists
cover the default branch?

- **Active on the default branch:** I limit it to the default branch and rerun. Its rules already
  apply there, and the update keeps the ones stricter than Ward's. Deleting it would lose those.
- **Not active, or not on the default branch:** limiting it would start rules there that don't apply
  today, and a check that never runs blocks every merge. I delete it and rerun, or I leave it as it
  is and go without Ward's ruleset. `automerge` then refuses, and the repo needs a dated `ruleset`
  exception in `stacks.json`.

Limiting or deleting it takes its rules off the other branches, and a second branch ruleset for them
is a `stop` too.

## Output

One line per decision, a word padded to seven characters and then the text:

| Word | Meaning |
|---|---|
| `inputs` | The caller inputs the files say this repo needs |
| `create` | The file or ruleset is missing and would be written |
| `edit` | `package.json` would get the scripts named, or the caller the `codeql` job |
| `keep` | What is there already matches |
| `drift` | What is there differs; the detail says how. Nothing is overwritten: I settle it by hand |
| `ask` | A choice that is mine: a `test` script's runner, a Svelte `typecheck` on a solution-style `tsconfig.json` (svelte-check reads one tsconfig, so I name the app's; beside a `type-check` script it offers that too), or `Directory.Build.props` on a repo already on Ward |
| `note` | A package a new script, or the fix a `drift` names, needs (I install it, the script never does), which tsconfig a Svelte `typecheck` should name, the repo's own `type-check` offered in place of the `typecheck` it adds, a `typecheck` with `--build` (each referenced tsconfig must set `noEmit`; `--build` still writes a `.tsbuildinfo` beside each, so `tsBuildInfoFile` belongs under `node_modules/.tmp`), or a CodeQL remark: default setup stays on until a caller has the `codeql` job, wait for `status` after turning it off, leave the job out on a private repo, what a private repo without GHAS goes without, a repo `files` could not read |
| `warn` | Files of a stack no module covers yet; the covered modules still apply, and the module is the next PR to Ward |
| `stop` | A precondition is not met: two candidates at one depth for an input no existing caller sets, a `node` input the caller set to settle a tie that names a folder without `package.json`, a `package.json` that is not valid JSON, a `package.json` that is not a JSON object, classic branch protection, two branch rulesets, a ruleset GitHub lists but does not show (a rerun can be enough), a ruleset that covers any branch but the default one, a ruleset with two rules of one type the template has, a ruleset or a repo setting that does not allow the squash auto-merge uses, a ruleset on a private repo on GitHub Free, a setting the token cannot read, auto-merge before the gate, a `--dir` that is not a readable checkout of the repo, default setup that does not list its languages, a language default setup scans that the `codeql` job would not, `ruleset` on an empty repo, an archived repo (every command but `status`; `files` can tell only with `GITHUB_TOKEN` set). Exit 1, nothing written |
| `wait` | CodeQL has not analyzed the default branch yet; rerun later. Exit 1 |
| `set` | A setting that would be turned on, or CodeQL default setup that would be turned off |
| `update` | A ruleset that exists and differs from the template; `--apply` brings it in line and keeps what the repo has that is stricter |
| `change` | One difference an `update` makes, with the old and the new value; printed with and without `--apply` |
| `rebase` | An open Dependabot PR that would be asked to rebase |
| `done` | A change `--apply` made |
| `wrote` | A file `--apply` wrote |
| `status` | The one-line state of a repo, printed by the `status` command |
| `usage` | The command was not understood; the text lists the accepted forms. Exit 1 |
| `error` | The API answered with a failure; the message says which call |

Exit code 0 means nothing to do or everything applied; 1 means stopped, waiting, or an error.

## What it never does

Overwrite a file that exists (the one edit to a caller only inserts the `codeql` job, and never on a private repo), install a
package, guess a `test` runner, merge a PR, enable auto-merge before the ruleset, write the ruleset
before CodeQL's first analysis, or turn CodeQL default setup off while no caller with the `codeql`
job is visible. `--no-codeql` is for a repo with no workflows at all, together with a dated
`ruleset` exception in `stacks.json`; every warded repo has the caller and with it an `actions`
analysis, so in practice it is unused. `--bypass-admin` is for a repo a token of mine pushes to
directly (the profile README), with the reason in the PR that adds it.

## Stack detection

The same `stacks.json` the audit reads. `node` is the directory of the one `package.json` (the
shallowest when there are several at different depths, unless an existing caller names another
folder that holds one); `dotnet` is the one solution file, or the one
project file when there is no solution; `dotnet-os` is `windows-latest` when a project sets `UseWPF`;
`dotnet-ef-project` is the directory of the one project referencing
`Microsoft.EntityFrameworkCore.Design`; `powershell` is the deepest directory that holds every
`*.Tests.ps1` (`tests` for a repo with one tests folder), and is never a tie, because Pester finds
the tests below it. A `.ps1` or `.psm1` without a Pester test file plans nothing: like a loose `.js`
file next to no `package.json`, a helper script is not a stack. A tie at one depth is a `stop`, unless the repo's caller
already sets that input: then its value is what the files say, and `dotnet-ef-startup-project`
follows `dotnet-ef-project` from the caller too, `""` when the caller leaves it out. A tie for an
input the caller does not mention is still mine to settle. Dependabot gets one block per
ecosystem and directory found: `github-actions` always, `npm` per `package.json` directory, `nuget` beside
the solution, `dotnet-sdk` per `global.json`, `docker` and `pip` per directory with their files.
