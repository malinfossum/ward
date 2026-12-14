// Every commit in a range must be authored by an allowed address and carry no
// AI attribution. On a pull request from a fork, the PR author's own GitHub
// noreply address is allowed too, since an outside contributor cannot be in
// allowed-emails. The identity job in ci.yml runs this.
import { pathToFileURL } from "node:url";
import { git } from "./git.mjs";

export const DEPENDABOT = "49699333+dependabot[bot]@users.noreply.github.com";
export const DEPENDABOT_LOGIN = "dependabot[bot]";
export const GITHUB_WEB = "noreply@github.com";

// Anchored to the start of a line, so prose that mentions a footer passes.
const ATTRIBUTION = /^claude-session:|^(🤖\s*)?generated with\b.*(claude|copilot|chatgpt|cursor)/i;
const AI_COAUTHOR = /claude|anthropic|copilot|openai|chatgpt|cursor/i;
const ADDRESS = /[^\s<>]+@[^\s<>]+/g;
// GitHub's noreply address for an account: `<id>+<login>@users.noreply.github.com`,
// or `<login>@users.noreply.github.com` for accounts made before July 2017.
const NOREPLY = /^(?:(\d+)\+)?([a-z\d][a-z\d-]*)@users\.noreply\.github\.com$/i;
// AI agents with a plain account rather than a `[bot]` one, which NOREPLY
// already refuses. Exact logins, so a person named jean-claude still passes.
const AI_AGENT_LOGIN = /^(copilot|claude)$/i;
const NOREPLY_DOMAIN = /@users\.noreply\.github\.com$/i;

// CI logs on a public repo are public: show enough to recognize an address,
// not enough to publish it.
export function redact(address) {
  const at = address.lastIndexOf("@");
  return at < 1 ? "…" : `${address[0]}…${address.slice(at)}`;
}

const redactLine = (line) => line.replace(ADDRESS, redact);

// The runner reads a lone \r as a line end, so text from a commit could
// otherwise start a workflow command of its own.
export const escapeData = (text) =>
  text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");

export function parseAllowed(value) {
  return value
    .split(/[\s,]+/)
    .map((address) => address.trim().toLowerCase())
    .filter(Boolean);
}

// Reads `git log -z` with LOG_FORMAT. A commit message can hold any byte but
// NUL, so records split on NUL and only the four separators before the message
// count: a \x1f inside the message stays part of it.
export const LOG_FORMAT = "--format=%H%x1f%P%x1f%ae%x1f%ce%x1f%B";

export function parseLog(raw) {
  return raw
    .split("\0")
    .map((record) => record.replace(/^\n+/, ""))
    .filter(Boolean)
    .map((record) => {
      const fields = [];
      let rest = record;
      for (let i = 0; i < 4; i++) {
        const at = rest.indexOf("\x1f");
        fields.push(at < 0 ? rest : rest.slice(0, at));
        rest = at < 0 ? "" : rest.slice(at + 1);
      }
      const [sha, parents, author, committer] = fields;
      const subject = rest.split(/\r?\n/, 1)[0];
      return {
        sha,
        parents: parents.split(" ").filter(Boolean),
        author,
        committer,
        subject,
        body: rest,
      };
    });
}

// A person's GitHub noreply address. An AI agent's, such as Copilot's coding
// agent, never counts.
function noreplyMatch(address) {
  const match = NOREPLY.exec(address);
  return match && !AI_AGENT_LOGIN.test(match[2]) ? match : null;
}

export const isNoreply = (address) => noreplyMatch(address) !== null;

// True when the address is this account's GitHub noreply address. The id
// decides when both sides carry one, because it survives a rename of the
// account; the login decides the older form.
export function isNoreplyOf(address, { login, id }) {
  const match = noreplyMatch(address);
  if (!match) return false;
  if (match[1] && id) return match[1] === String(id);
  return match[2].toLowerCase() === login.toLowerCase();
}

// The PR author, when the pull request comes from a fork; nobody otherwise. A
// branch in the repo itself belongs to someone with write access, who goes in
// allowed-emails instead. GitHub empties the head repo when the fork is
// deleted, which only a fork can be while its pull request stays open.
export function forkGuest({ login, id, headRepo, repository }) {
  if (!login || !repository || headRepo.toLowerCase() === repository.toLowerCase()) {
    return undefined;
  }
  return { login, id };
}

// A merge commit GitHub made, whatever subject the merge box or the repo's
// default gave it. On main, behind the ruleset's pull request rule, that is a
// merged pull request. Elsewhere it can also be Update branch or Sync fork.
export const isGitHubMerge = (commit) =>
  commit.parents.length > 1 && commit.committer.toLowerCase() === GITHUB_WEB;

export function textProblems(text, { allowed, allowHumanCoauthors }) {
  // A squash merge adds a co-author line for every other author, including me
  // and Dependabot, so those addresses pass.
  const own = new Set([...allowed, DEPENDABOT]);
  const problems = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (ATTRIBUTION.test(line)) {
      problems.push(`attribution line: ${redactLine(line)}`);
      continue;
    }
    if (!/^co-authored-by:/i.test(line)) continue;
    const address = (line.match(/<([^>]+)>/)?.[1] ?? "").toLowerCase();
    if (AI_COAUTHOR.test(line) || (!own.has(address) && !allowHumanCoauthors)) {
      problems.push(`co-author line: ${redactLine(line)}`);
    }
  }
  return problems;
}

// Dependabot PRs quote upstream release notes, which I do not control.
export function prTextProblems({ author, title, body }, policy) {
  if (author === DEPENDABOT_LOGIN) return [];
  return textProblems(`${title}\n${body}`, policy);
}

// The author and committer addresses that fail, each with its role.
// `guest(address)` is true for an address that passes beyond the allowed ones.
export function failingAddresses(commit, policy, guest = () => false) {
  const allowed = (address) => {
    const lower = address.toLowerCase();
    return policy.allowed.includes(lower) || lower === DEPENDABOT || guest(address);
  };
  const failing = [];
  if (!allowed(commit.author)) failing.push({ role: "authored", address: commit.author });
  if (!allowed(commit.committer) && commit.committer.toLowerCase() !== GITHUB_WEB) {
    failing.push({ role: "committed", address: commit.committer });
  }
  return failing;
}

export function commitProblems(commit, policy, guest = () => false) {
  return [
    ...failingAddresses(commit, policy, guest).map(
      ({ role, address }) => `${role} by <${redact(address)}>`,
    ),
    ...textProblems(commit.body, policy),
  ];
}

function main() {
  const env = process.env;
  const policy = {
    allowed: parseAllowed(env.ALLOWED ?? ""),
    allowHumanCoauthors: env.ALLOW_HUMAN_COAUTHORS === "true",
  };
  const head = env.HEAD || "HEAD";
  const range = /^0*$/.test(env.BASE ?? "") ? ["-1", head] : [`${env.BASE}..${head}`];
  const read = (args) => {
    const result = git(process.cwd(), args);
    if (result.status !== 0) {
      throw new Error(`git ${args[0]} failed: ${result.error?.message ?? result.stderr}`);
    }
    return result.stdout;
  };
  const pullRequest = Boolean(env.PR_AUTHOR);
  const defaultBranch = env.DEFAULT_BRANCH ?? "";
  // A pull request into a branch behind the default one (a stacked PR) would
  // otherwise re-check commits the default branch already holds, such as a
  // fork's commits a GitHub merge brought in, against this PR's author. Those
  // commits are on the default branch already, so this PR brings nothing new
  // from them, and the range stops there. A push run never cuts its range:
  // on the default branch that would leave nothing to check.
  const mainRef = `refs/remotes/origin/${defaultBranch}`;
  let onMain = [];
  if (pullRequest && defaultBranch !== "") {
    if (git(process.cwd(), ["rev-parse", "--verify", "--quiet", mainRef]).status === 0) {
      onMain = ["--not", mainRef];
    } else {
      console.log(
        `::notice::${escapeData(`${mainRef} wasn't fetched, so commits the default branch already holds were checked too.`)}`,
      );
    }
  }
  // The closing "--" keeps git from reading a ref as a path in the tree.
  const commits = parseLog(read(["log", "-z", LOG_FORMAT, ...range, ...onMain, "--"]));

  const prGuest = forkGuest({
    login: env.PR_AUTHOR ?? "",
    id: env.PR_AUTHOR_ID ?? "",
    headRepo: env.PR_HEAD_REPO ?? "",
    repository: env.REPOSITORY ?? "",
  });
  // On a push to the default branch, the commits a merge GitHub made brought in.
  // Their pull request's own run checked each against its author, whom this run
  // can't name, so any person's GitHub noreply address passes on them. No other
  // run vouches this way: a merge inside a fork, on a stacked branch or on any
  // branch the ruleset doesn't guard went through no gate.
  const vouches = !pullRequest && defaultBranch !== "" && env.REF === `refs/heads/${defaultBranch}`;
  const merged = new Set();
  for (const commit of vouches ? commits.filter(isGitHubMerge) : []) {
    const [firstParent, ...mergedParents] = commit.parents;
    for (const parent of mergedParents) {
      for (const sha of read(["rev-list", `${firstParent}..${parent}`]).split("\n")) {
        if (sha) merged.add(sha);
      }
    }
  }

  let bad = 0;
  let realAddresses = 0;
  let noreplyProblems = 0;
  for (const commit of commits) {
    const guest = (address) =>
      (prGuest !== undefined && isNoreplyOf(address, prGuest)) ||
      (merged.has(commit.sha) && isNoreply(address));
    for (const problem of commitProblems(commit, policy, guest)) {
      console.log(
        `::error::${escapeData(`${commit.sha.slice(0, 7)} ${problem} (${commit.subject})`)}`,
      );
      bad++;
    }
    const failing = failingAddresses(commit, policy, guest).map(({ address }) => address);
    // A real address, which a fork contributor can swap for their noreply one.
    if (failing.some((address) => !NOREPLY_DOMAIN.test(address))) realAddresses++;
    // A person's noreply address on a commit no GitHub merge brought in (and
    // that is no such merge itself): the trace a squash or rebase merge of a
    // fork PR leaves.
    if (!isGitHubMerge(commit) && failing.some(isNoreply)) noreplyProblems++;
  }
  const pr = { author: env.PR_AUTHOR ?? "", title: env.PR_TITLE ?? "", body: env.PR_BODY ?? "" };
  for (const problem of prTextProblems(pr, policy)) {
    console.log(`::error::${escapeData(`Pull request ${problem}`)}`);
    bad++;
  }
  if (bad === 0 && commits.length === 0 && onMain.length > 0) {
    console.log("No commits beyond the default branch to check.");
  } else if (bad === 0) {
    console.log("Every commit is authored by an allowed address and carries no AI attribution.");
  } else if (prGuest && realAddresses) {
    console.log(
      "::notice::Commits on a pull request from a fork pass when they use your GitHub noreply address: https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address",
    );
  } else if (vouches && noreplyProblems) {
    console.log(
      "::notice::A pull request from a fork passes here only when it was merged with a merge commit; a squash or rebase merge leaves its author's commit on main without one.",
    );
  }
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
