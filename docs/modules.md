# Modules

`ci.yml` starts one job per module. An empty input turns the module off, and the `gate` job reads every result. The inputs and their defaults are at the top of [`ci.yml`](../.github/workflows/ci.yml).

## identity

Always on. Every commit must be mine or Dependabot's, and none may carry AI attribution. On a pull request from a fork, the PR author's own GitHub noreply address passes too. Merge fork PRs with a merge commit.

## node

Input: `node`, the folder of the npm project.

Runs the scripts it finds in `package.json`: `lint`, `typecheck`, `test`, `build`, `deploy:check`, `test:e2e` and `test:a11y`. A lint that changes a tracked file fails the module.

`a11y` controls the repo's own `test:a11y` script. `off` (the default) skips it, `warn` reports a failure without failing the module, and `strict` fails it.

`a11y-parts` splits `test:a11y` across up to 8 machines, for a site whose run does not fit in one 30 minute job. It needs `@malinfossum/ward-a11y`. The `node` job then runs everything else, each part builds the site and runs its share, and a last job merges the records and runs the checks that need the whole run: coverage, duplicate titles and stale baseline entries. `ward / gate` waits for all of it. Two callers in one workflow cannot both split the same folder, since the records are named after it.

## dotnet

Input: `dotnet`, a folder or a solution file.

1. Restore, with the repo's tool manifest first
2. Build with warnings as errors
3. `dotnet format`
4. Test. A test project is required
5. EF Core check for model changes without a migration, when `dotnet-ef-project` is set. Its path starts at the repo root

## powershell

Input: `powershell`, the tests folder or one test file.

Runs Pester 5 under PowerShell 7 on `windows-latest`. Any failed test, block or test file fails the module, and so does a path with no `*.Tests.ps1`.
