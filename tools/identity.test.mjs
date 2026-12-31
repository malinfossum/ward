import assert from "node:assert/strict";
import { test } from "node:test";
import {
  commitProblems,
  DEPENDABOT,
  escapeData,
  forkGuest,
  GITHUB_WEB,
  isGitHubMerge,
  isNoreply,
  isNoreplyOf,
  parseAllowed,
  parseLog,
  prTextProblems,
  redact,
  textProblems,
} from "./identity.mjs";

const ME = "malinfossum.dev@proton.me";
const policy = { allowed: [ME], allowHumanCoauthors: false };
const commit = (over = {}) => ({
  sha: "abc1234",
  author: ME,
  committer: ME,
  subject: "Fix",
  body: "Fix\n",
  ...over,
});

test("parseLog splits records and fields", () => {
  const raw = `a1\x1fp1 p2\x1f${ME}\x1f${GITHUB_WEB}\x1fFirst\n\nbody\n\0b2\x1f\x1f${DEPENDABOT}\x1f${GITHUB_WEB}\x1fBump x\n\0`;
  const commits = parseLog(raw);
  assert.equal(commits.length, 2);
  assert.deepEqual(commits[0], {
    sha: "a1",
    parents: ["p1", "p2"],
    author: ME,
    committer: GITHUB_WEB,
    subject: "First",
    body: "First\n\nbody\n",
  });
  assert.equal(commits[1].author, DEPENDABOT);
  assert.equal(commits[1].subject, "Bump x");
  assert.deepEqual(commits[1].parents, []);
});

test("parseLog keeps separator bytes inside a message, so a later trailer is still read", () => {
  const body = "Fix\x1fmore\x1e\n\nClaude-Session: abc\n";
  const [parsed] = parseLog(`a1\x1f\x1f${ME}\x1f${ME}\x1f${body}\0`);
  assert.equal(parsed.body, body);
  assert.equal(parsed.subject, "Fix\x1fmore\x1e");
  assert.deepEqual(commitProblems(parsed, policy), ["attribution line: Claude-Session: abc"]);
});

test("escapeData keeps a commit's text from starting a workflow command", () => {
  assert.equal(escapeData("Fix\r::warning::forged 100%\n"), "Fix%0D::warning::forged 100%25%0A");
});

const KIM = { login: "kim-dev", id: 4242 };
const KIM_NOREPLY = "4242+kim-dev@users.noreply.github.com";
const kim = (address) => isNoreplyOf(address, KIM);

test("isNoreplyOf matches an account's noreply address in both of GitHub's forms", () => {
  assert.ok(isNoreplyOf(KIM_NOREPLY, KIM));
  assert.ok(isNoreplyOf("4242+Kim-Dev@users.noreply.github.com", KIM));
  assert.ok(isNoreplyOf("kim-dev@users.noreply.github.com", KIM));
  assert.ok(isNoreplyOf(KIM_NOREPLY, { login: "kim-dev" }));
});

test("isNoreplyOf lets the id decide, so a renamed account keeps its old address", () => {
  assert.ok(isNoreplyOf("4242+kim-old@users.noreply.github.com", KIM));
  assert.ok(!isNoreplyOf("9999+kim-dev@users.noreply.github.com", KIM));
});

test("isNoreplyOf refuses another account and real addresses", () => {
  assert.ok(!isNoreplyOf("kim@users.noreply.github.com", KIM));
  assert.ok(!isNoreplyOf("4242+kim@users.noreply.github.com", { login: "kim-dev" }));
  assert.ok(!isNoreplyOf("kim-dev@example.com", KIM));
  assert.ok(!isNoreplyOf("kim-dev@users.noreply.github.com.evil.example", KIM));
  assert.ok(!isNoreplyOf(GITHUB_WEB, KIM));
});

test("isNoreply matches any account's noreply address and nothing else", () => {
  assert.ok(isNoreply(KIM_NOREPLY));
  assert.ok(isNoreply("kim-dev@users.noreply.github.com"));
  assert.ok(!isNoreply(GITHUB_WEB));
  assert.ok(!isNoreply(ME));
});

test("an AI agent's noreply address never counts as a person's", () => {
  assert.ok(!isNoreply("198982749+Copilot@users.noreply.github.com"));
  assert.ok(!isNoreply("claude@users.noreply.github.com"));
  const agent = { login: "Copilot", id: 198982749 };
  assert.ok(!isNoreplyOf("198982749+Copilot@users.noreply.github.com", agent));
});

test("a person whose login only contains an agent's name still counts", () => {
  assert.ok(isNoreply("777+jean-claude@users.noreply.github.com"));
  assert.ok(isNoreply("cursory-dev@users.noreply.github.com"));
});

test("forkGuest names the PR author only on a pull request from a fork", () => {
  const pr = { login: "kim-dev", id: "4242", repository: "rookdex/rookdex" };
  assert.deepEqual(forkGuest({ ...pr, headRepo: "kim-dev/rookdex" }), {
    login: "kim-dev",
    id: "4242",
  });
  assert.equal(forkGuest({ ...pr, headRepo: "Rookdex/Rookdex" }), undefined);
  assert.equal(forkGuest({ ...pr, login: "", headRepo: "kim-dev/rookdex" }), undefined);
  assert.equal(forkGuest({ ...pr, repository: "", headRepo: "kim-dev/rookdex" }), undefined);
});

test("forkGuest still names the PR author once the fork is deleted", () => {
  const pr = { login: "kim-dev", id: "4242", repository: "rookdex/rookdex", headRepo: "" };
  assert.deepEqual(forkGuest(pr), { login: "kim-dev", id: "4242" });
});

test("a guest's address passes as author and committer", () => {
  const c = commit({ author: KIM_NOREPLY, committer: KIM_NOREPLY });
  assert.deepEqual(commitProblems(c, policy, kim), []);
  assert.deepEqual(
    commitProblems(commit({ author: KIM_NOREPLY, committer: GITHUB_WEB }), policy, kim),
    [],
  );
});

test("a guest leaves other accounts and real addresses failing", () => {
  const other = commit({ author: "77+someone@users.noreply.github.com" });
  assert.deepEqual(commitProblems(other, policy, kim), [
    "authored by <7…@users.noreply.github.com>",
  ]);
  assert.equal(commitProblems(commit({ author: "kim@example.com" }), policy, kim).length, 1);
  assert.equal(commitProblems(commit({ author: KIM_NOREPLY }), policy).length, 1);
});

test("a guest's commit still fails an AI attribution line", () => {
  const body = "Fix\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n";
  const c = commit({ author: KIM_NOREPLY, committer: KIM_NOREPLY, body });
  assert.equal(commitProblems(c, policy, kim).length, 1);
});

test("isGitHubMerge needs two parents and GitHub as committer, whatever the subject", () => {
  const merge = (over = {}) =>
    commit({ parents: ["a", "b"], committer: GITHUB_WEB, subject: "Name the counts", ...over });
  assert.ok(isGitHubMerge(merge()));
  assert.ok(!isGitHubMerge(merge({ committer: ME })));
  assert.ok(!isGitHubMerge(merge({ parents: ["a"] })));
});

test("parseAllowed splits on commas and newlines and lowercases", () => {
  assert.deepEqual(parseAllowed("A@x.no, b@y.no\nc@z.no"), ["a@x.no", "b@y.no", "c@z.no"]);
  assert.deepEqual(parseAllowed(""), []);
});

test("my own commit passes", () => {
  assert.deepEqual(commitProblems(commit(), policy), []);
});

test("address case does not matter", () => {
  assert.deepEqual(commitProblems(commit({ author: "MalinFossum.Dev@proton.me" }), policy), []);
});

test("a commit merged in the web UI passes", () => {
  assert.deepEqual(commitProblems(commit({ committer: GITHUB_WEB }), policy), []);
});

test("a Dependabot commit passes", () => {
  const c = commit({ author: DEPENDABOT, committer: GITHUB_WEB });
  assert.deepEqual(commitProblems(c, policy), []);
});

test("a commit by anyone else fails, with the address redacted", () => {
  const problems = commitProblems(commit({ author: "noreply@anthropic.com" }), policy);
  assert.deepEqual(problems, ["authored by <n…@anthropic.com>"]);
});

test("redact keeps the first character and the domain", () => {
  assert.equal(redact("private@example.com"), "p…@example.com");
  assert.deepEqual(textProblems("Co-authored-by: Kim <kim@example.com>\n", policy), [
    "co-author line: Co-authored-by: Kim <k…@example.com>",
  ]);
});

test("the Claude Code footer fails", () => {
  const body = "Fix\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n";
  assert.equal(commitProblems(commit({ body }), policy).length, 1);
});

test("a Claude-Session trailer fails", () => {
  assert.equal(textProblems("Fix\n\nClaude-Session: abc\n", policy).length, 1);
});

test("plain prose about generating passes", () => {
  assert.deepEqual(textProblems("Icons generated with a script\n", policy), []);
});

test("a footer quoted inside a line passes", () => {
  const text = "Blocks lines like Generated with Claude Code\n- Generated with Copilot upstream\n";
  assert.deepEqual(textProblems(text, policy), []);
});

test("a human co-author is blocked by default", () => {
  assert.equal(textProblems("Fix\n\nCo-authored-by: Kim <kim@example.com>\n", policy).length, 1);
});

test("a human co-author passes when the repo allows it", () => {
  const joint = { ...policy, allowHumanCoauthors: true };
  assert.deepEqual(textProblems("Fix\n\nCo-authored-by: Kim <kim@example.com>\n", joint), []);
});

test("an AI co-author fails even when human co-authors are allowed", () => {
  const joint = { ...policy, allowHumanCoauthors: true };
  const line = "Co-Authored-By: Claude <noreply@anthropic.com>";
  assert.equal(textProblems(`Fix\n\n${line}\n`, joint).length, 1);
});

test("a squash merge's co-author line for me or Dependabot passes", () => {
  const mine = `Co-authored-by: Malin <${ME}>`;
  const bot = `Co-authored-by: dependabot[bot] <${DEPENDABOT}>`;
  assert.deepEqual(textProblems(`Bump x\n\n${mine}\n${bot}\n`, policy), []);
});

test("a Dependabot squash commit with my co-author trailer passes", () => {
  const trailers = `Signed-off-by: dependabot[bot] <support@github.com>\nCo-authored-by: Malin Fossum <${ME}>`;
  const body = `Bumps x.\n\n${trailers}\n`;
  const squash = commit({ author: DEPENDABOT, committer: GITHUB_WEB, body });
  assert.deepEqual(commitProblems(squash, policy), []);
});

test("a Dependabot PR's title and body are not checked", () => {
  const pr = { title: "Bump x", body: "Release notes\n\nGenerated with Copilot\n" };
  assert.deepEqual(prTextProblems({ ...pr, author: "dependabot[bot]" }, policy), []);
  assert.equal(prTextProblems({ ...pr, author: "malinfossum" }, policy).length, 1);
});
