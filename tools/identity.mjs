// Every commit in a range must be authored by an allowed address and carry no
// AI attribution. On a pull request from a fork, the PR author's own GitHub
// noreply address is allowed too, since an outside contributor cannot be in
// allowed-emails. The identity job in ci.yml runs this.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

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
// The subject GitHub gives the merge commit it makes when a pull request merges.
const MERGED_PR = /^Merge pull request #\d+ from ([a-z\d][a-z\d-]*)\//i;

// CI logs on a public repo are public: show enough to recognise an address,
// not enough to publish it.
export function redact(address) {
  const at = address.lastIndexOf("@");
  return at < 1 ? "…" : `${address[0]}…${address.slice(at)}`;
}

const redactLine = (line) => line.replace(ADDRESS, redact);

export function parseAllowed(value) {
  return value
    .split(/[\s,]+/)
    .map((address) => address.trim().toLowerCase())
    .filter(Boolean);
}

export function parseLog(raw) {
  return raw
    .split("\x1e")
    .map((record) => record.replace(/^\s+/, ""))
    .filter(Boolean)
    .map((record) => {
      const [sha, parents, author, committer, subject, body = ""] = record.split("\x1f");
      return { sha, parents: parents.split(" ").filter(Boolean), author, committer, subject, body };
    });
}

// True when the address is this account's GitHub noreply address. The id is
// compared when both sides have one; the login alone decides the older form.
export function isNoreplyOf(address, { login, id }) {
  const match = NOREPLY.exec(address);
  if (!match || match[2].toLowerCase() !== login.toLowerCase()) return false;
  return !match[1] || !id || match[1] === String(id);
}

// The PR author, when the pull request comes from a fork; nobody otherwise. A
// branch in the repo itself belongs to someone with write access, who goes in
// allowed-emails instead.
export function forkGuest({ login, id, headRepo, repository }) {
  if (!login || !headRepo || headRepo.toLowerCase() === repository.toLowerCase()) return undefined;
  return { login, id };
}

// The fork owner named by a merge commit GitHub made for a pull request, or
// undefined. The commits that merge brought in were checked on that pull
// request, under its author's noreply address. A merge from a branch in the
// repo itself names the repo's owner and gets no guest.
export function mergedForkLogin(commit, owner) {
  if (commit.committer.toLowerCase() !== GITHUB_WEB) return undefined;
  const login = MERGED_PR.exec(commit.subject)?.[1];
  if (!login || login.toLowerCase() === owner?.toLowerCase()) return undefined;
  return login;
}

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

// `guest` is a fork PR's author ({ login, id }), whose noreply address passes.
export function commitProblems(commit, policy, guest) {
  const own = new Set([...policy.allowed, DEPENDABOT]);
  const allowed = (address) =>
    own.has(address.toLowerCase()) || (guest !== undefined && isNoreplyOf(address, guest));
  const problems = [];
  if (!allowed(commit.author)) {
    problems.push(`authored by <${redact(commit.author)}>`);
  }
  if (!allowed(commit.committer) && commit.committer.toLowerCase() !== GITHUB_WEB) {
    problems.push(`committed by <${redact(commit.committer)}>`);
  }
  problems.push(...textProblems(commit.body, policy));
  return problems;
}

function main() {
  const env = process.env;
  const policy = {
    allowed: parseAllowed(env.ALLOWED ?? ""),
    allowHumanCoauthors: env.ALLOW_HUMAN_COAUTHORS === "true",
  };
  const head = env.HEAD || "HEAD";
  const range = /^0*$/.test(env.BASE ?? "") ? ["-1", head] : [`${env.BASE}..${head}`];
  const format = "--format=%H%x1f%P%x1f%ae%x1f%ce%x1f%s%x1f%B%x1e";
  const git = (args) => execFileSync("git", args, { encoding: "utf8" });
  const commits = parseLog(git(["log", format, ...range]));

  const repository = env.REPOSITORY ?? "";
  const prGuest = forkGuest({
    login: env.PR_AUTHOR ?? "",
    id: env.PR_AUTHOR_ID ?? "",
    headRepo: env.PR_HEAD_REPO ?? "",
    repository,
  });
  // On a push, each GitHub merge of a fork PR vouches for the commits it brought in.
  const mergedGuests = new Map();
  for (const commit of commits) {
    const login = mergedForkLogin(commit, repository.split("/")[0]);
    const [main, branch] = commit.parents;
    if (!login || !branch) continue;
    const brought = git(["rev-list", `${main}..${branch}`])
      .split("\n")
      .filter(Boolean);
    for (const sha of brought) mergedGuests.set(sha, { login });
  }

  let bad = 0;
  for (const commit of commits) {
    const guest = prGuest ?? mergedGuests.get(commit.sha);
    for (const problem of commitProblems(commit, policy, guest)) {
      console.log(`::error::${commit.sha.slice(0, 7)} ${problem} (${commit.subject})`);
      bad++;
    }
  }
  const pr = { author: env.PR_AUTHOR ?? "", title: env.PR_TITLE ?? "", body: env.PR_BODY ?? "" };
  for (const problem of prTextProblems(pr, policy)) {
    console.log(`::error::Pull request ${problem}`);
    bad++;
  }
  if (bad === 0) {
    console.log("Every commit is authored by an allowed address and carries no AI attribution.");
  } else if (prGuest) {
    console.log(
      "::notice::Commits on a pull request from a fork pass when they use your GitHub noreply address: https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address",
    );
  }
  process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
