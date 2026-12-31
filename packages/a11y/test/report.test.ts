import assert from "node:assert/strict";
import { test } from "node:test";
import {
  annotate,
  annotations,
  failureMessage,
  labelText,
  plural,
  type RouteReport,
  summaryTable,
  terminalLines,
} from "../src/report.ts";
import { finding } from "../src/rules.ts";

// A runner sets this, and the tests below decide for themselves when it is on.
delete process.env.GITHUB_ACTIONS;

const lang = finding("structure/lang", "/about", "html", "No lang.");
const h1 = finding("structure/one-h1", "/about", "main > h1:nth-of-type(2)", "Two h1.");
const spoof = finding("structure/one-h1", "/about", "#a\n::error::spoofed", "x\n::error::spoofed");
const piped = finding("structure/heading-order", "/search", "#a|b`c<d", "Skips a level.");

const report = (over: Partial<RouteReport> = {}): RouteReport => ({
  project: "dark-nb",
  where: "/about",
  failing: [],
  known: [],
  warnings: [],
  doubled: [],
  ...over,
});

const startsACommand = /^\s*::/m;

const multiEntry = {
  where: "/about",
  rule: "structure/one-h1",
  target: "h1",
  reason: "r",
  issue: "https://github.com/malinfossum/example/issues/1",
  expires: "2027-01-15",
};

test("a house rule is never called WCAG, and a WCAG finding names its criterion", () => {
  assert.equal(labelText(lang), "WCAG 3.1.1");
  assert.equal(labelText(h1), "house rule");
  assert.equal(labelText({ ...h1, label: "warning" }), "warning");
});

test("plural adds an s except for one", () => {
  assert.equal(plural(1, "finding"), "1 finding");
  assert.equal(plural(0, "finding"), "0 findings");
  assert.equal(plural(2, "route"), "2 routes");
});

test("the failure message lists every finding and the entries ready to paste", () => {
  const message = failureMessage(report({ failing: [lang, h1] }), []);
  assert.match(message, /^\/about \(dark-nb\): 2 findings not in the baseline$/m);
  assert.match(message, /WCAG 3\.1\.1 {2}structure\/lang {2}html/);
  assert.match(message, /house rule {2}structure\/one-h1/);
  assert.match(message, /fix: https:\/\/github\.com\/malinfossum\/ward\//);
  const pasted = JSON.parse(message.slice(message.indexOf("[\n")));
  assert.equal(pasted.length, 2);
  assert.deepEqual(pasted[0], {
    where: "/about",
    rule: "structure/lang",
    target: "html",
    reason: "",
    issue: "",
    expires: "",
  });
});

test("an entry that matches two findings is said in the message", () => {
  const message = failureMessage(report(), [multiEntry]);
  assert.match(message, /matches more than one finding/);
  assert.doesNotMatch(message, /paste/);
});

test("with nothing failing, the first line names the multi-match and never says 0 findings", () => {
  const one = failureMessage(report(), [multiEntry]).split("\n")[0] ?? "";
  assert.doesNotMatch(one, /0 findings/);
  assert.equal(one, "/about (dark-nb): a baseline entry matches more than one finding");
  const several = failureMessage(report(), [multiEntry, { ...multiEntry, rule: "structure/lang" }]);
  assert.equal(
    several.split("\n")[0],
    "/about (dark-nb): 2 baseline entries match more than one finding",
  );
});

test("with findings failing and a multi entry, the brief's header stays", () => {
  const message = failureMessage(report({ failing: [lang] }), [multiEntry]);
  assert.match(message, /^\/about \(dark-nb\): 1 finding not in the baseline$/m);
  assert.match(message, /matches more than one finding/);
});

test("page text with a line break never starts a line, in the message or the terminal list", () => {
  const message = failureMessage(report({ failing: [spoof] }), []);
  assert.doesNotMatch(message, startsACommand);
  assert.doesNotMatch(terminalLines([report({ failing: [spoof] })]).join("\n"), startsACommand);
});

test("page text with a line break never starts a line in the summary or the annotations", () => {
  const spoofedWhere = { ...spoof, where: "/x\n::error::spoofed" };
  const reports = [report({ where: spoofedWhere.where, failing: [spoofedWhere, spoof] })];
  assert.doesNotMatch(summaryTable(reports), startsACommand);
  assert.doesNotMatch(terminalLines(reports).join("\n"), startsACommand);
  assert.doesNotMatch(failureMessage(reports[0] as RouteReport, []), startsACommand);
  for (const line of annotations(reports)) {
    assert.equal(line.split("\n").length, 1);
    assert.match(line, /^::error title=/);
  }
});

test("the terminal list groups by route and names the projects a finding showed up in", () => {
  const lines = terminalLines([
    report({ failing: [lang], known: [h1] }),
    report({ project: "light-nb", failing: [lang] }),
    report({ where: "/search", failing: [{ ...piped, label: "warning" }] }),
  ]).join("\n");
  assert.match(lines, /^\/about$/m);
  assert.match(lines, /WCAG 3\.1\.1 {2}structure\/lang {2}html {2}\(dark-nb, light-nb\)/);
  assert.match(lines, /1 known finding, listed in the baseline/);
  assert.match(lines, /^\/search$/m);
  assert.equal(lines.match(/structure\/lang/g)?.length, 1);
});

test("a run with nothing to say prints nothing", () => {
  assert.deepEqual(terminalLines([report()]), []);
  assert.deepEqual(annotations([report()]), []);
});

test("one annotation per rule, an error for a failing rule and a warning for a warning", () => {
  const lines = annotations([
    report({ failing: [lang, h1, spoof] }),
    report({ project: "light-nb", failing: [lang] }),
    report({ where: "/search", warnings: [{ ...piped, label: "warning" }] }),
  ]);
  assert.equal(lines.length, 3);
  assert.match(
    lines[0] ?? "",
    /^::error title=ward-a11y structure\/lang::WCAG 3\.1\.1: 1 finding on 1 route\./,
  );
  assert.match(
    lines[1] ?? "",
    /^::error title=ward-a11y structure\/one-h1::house rule: 2 findings on 1 route\./,
  );
  assert.match(lines[2] ?? "", /^::warning title=ward-a11y structure\/heading-order::/);
});

test("a message of x, line break, ::error::spoofed stays one annotation", () => {
  const lines = annotations([report({ failing: [spoof] })]);
  assert.equal(lines.length, 1);
  assert.equal(lines.join("\n").split("\n").length, 1);
  assert.doesNotMatch(lines[0] ?? "", /\n/);
});

test("a setup line is plain text on my machine and a workflow command on GitHub, on one line either way", () => {
  assert.equal(annotate("warning", "a\nb"), "ward-a11y warning: a b");
  process.env.GITHUB_ACTIONS = "true";
  try {
    assert.equal(annotate("error", "50% of a\nb"), "::error::50%25 of a b");
  } finally {
    delete process.env.GITHUB_ACTIONS;
  }
});

test("the summary table counts each element once across projects and survives a pipe in a target", () => {
  const table = summaryTable([
    report({ failing: [lang, h1] }),
    report({ project: "light-nb", failing: [lang] }),
    report({ where: "/search", failing: [piped, { ...piped, target: "#second" }] }),
  ]);
  const rows = table.split("\n").filter((line) => line.startsWith("| /"));
  assert.deepEqual(rows, [
    "| /about | WCAG 3.1.1 | structure/lang | 1 |",
    "| /about | house rule | structure/one-h1 | 1 |",
    "| /search | house rule | structure/heading-order | 2 |",
  ]);
  for (const row of table.split("\n").filter((line) => line.startsWith("|"))) {
    assert.equal(row.replaceAll("\\|", "").split("|").length, 6, row);
  }
});

test("a where that holds table characters is escaped in the summary", () => {
  const odd = { ...h1, where: "saves | a `filter` <b>" };
  const table = summaryTable([report({ where: odd.where, failing: [odd] })]);
  assert.match(table, /\| saves \\\| a \\`filter\\` &lt;b> \|/);
});

test("text that starts with :: never starts an output line, in any field or output", () => {
  for (const text of ["::error::x", "\n::error::x"]) {
    for (const field of ["message", "target", "where"] as const) {
      const bad = { ...h1, [field]: text };
      const one = report({ where: bad.where, failing: [bad], known: [bad], warnings: [bad] });
      const outputs = [
        failureMessage(one, []),
        terminalLines([one]).join("\n"),
        summaryTable([one]),
      ];
      for (const output of outputs) assert.doesNotMatch(output, startsACommand, `${field} ${text}`);
      for (const line of annotations([one])) {
        assert.equal(line.split("\n").length, 1);
        assert.match(line, /^::(error|warning) title=/);
        assert.doesNotMatch(line.slice(2), /^\s*::/m);
      }
    }
  }
});

test("markdown in a summary cell is escaped and entities are not live", () => {
  const where = "[x](http://e.com) ![i](http://e.com/i.png) *a* _b_ &lt; <b>";
  const table = summaryTable([report({ where, failing: [{ ...h1, where }] })]);
  const row = table.split("\n").find((line) => line.startsWith("| \\[")) ?? "";
  assert.equal(
    row,
    "| \\[x\\](http://e.com) \\!\\[i\\](http://e.com/i.png) \\*a\\* \\_b\\_ &amp;lt; &lt;b> | house rule | structure/one-h1 | 1 |",
  );
});

test("the summary of a clean run says so", () => {
  assert.match(summaryTable([report()]), /No findings\./);
});

test("a green run with baselined findings says so, and one with none says No findings", () => {
  assert.match(
    summaryTable([report({ known: [lang] })]),
    /No new findings\. 1 is listed in the baseline\./,
  );
  const two = summaryTable([
    report({ known: [lang, h1] }),
    report({ project: "light-nb", known: [lang] }),
  ]);
  assert.match(two, /No new findings\. 2 are listed in the baseline\./);
  assert.doesNotMatch(two, /No findings\./);
  assert.match(summaryTable([report()]), /No findings\./);
});

test("a project name with a line break never starts a line of the failure message", () => {
  const message = failureMessage(
    report({ project: "dark\n::error::spoofed", failing: [lang] }),
    [],
  );
  assert.doesNotMatch(message, startsACommand);
  assert.match(message, /^\/about \(dark ::error::spoofed\): 1 finding not in the baseline$/m);
});

test("an entry that matches two findings is listed once under its route in the terminal", () => {
  const lines = terminalLines([
    report({ doubled: ["structure/one-h1 h1"] }),
    report({ project: "light-nb", doubled: ["structure/one-h1 h1"] }),
  ]).join("\n");
  assert.match(lines, /^ward-a11y findings$/m);
  assert.match(lines, /^\/about$/m);
  assert.equal(
    lines.match(/The baseline entry structure\/one-h1 h1 matches more than one finding\./g)?.length,
    1,
  );
});

test("a run red only from a double match never says No findings or No new findings", () => {
  const onlyDoubled = summaryTable([report({ known: [lang], doubled: ["structure/one-h1 h1"] })]);
  assert.doesNotMatch(onlyDoubled, /No findings\.|No new findings/);
  assert.match(onlyDoubled, /^### ward-a11y$/m);
  assert.match(onlyDoubled, /match more than one finding each/);
  assert.match(onlyDoubled, /^- \/about: structure\/one-h1 h1$/m);

  const withRows = summaryTable([report({ failing: [h1], doubled: ["structure/lang html"] })]);
  assert.match(withRows, /^\| \/about \| house rule \| structure\/one-h1 \| 1 \|$/m);
  assert.match(withRows, /^- \/about: structure\/lang html$/m);

  const spoofed = summaryTable([report({ doubled: ["a\n::error::x"] })]);
  assert.doesNotMatch(spoofed, startsACommand);
});

test("an annotation counts scenarios apart from routes", () => {
  const at = (where: string): RouteReport =>
    report({ where, failing: [finding("announce/repeated", where, "#status", "Twice.")] });
  assert.match(annotations([at("saves")])[0] ?? "", /1 finding in 1 scenario\./);
  assert.match(
    annotations([at("saves"), at("/")])[0] ?? "",
    /2 findings on 1 route and in 1 scenario\./,
  );
});

test("an entry ready to paste holds no runner command and still parses to its target", () => {
  const target = `img[alt="##[error]\u009b\u2028x"]`;
  const message = failureMessage(
    report({ failing: [finding("structure/one-h1", "/", target, "x")] }),
    [],
  );
  assert.doesNotMatch(message, /##\[|[\u007f-\u009f\u2028]/);
  const json = message.slice(message.lastIndexOf("fill in reason, issue and expires:") + 34);
  assert.equal(JSON.parse(json)[0].target, target);
});

test("a missing main gets no entry to paste, since the setup would refuse it", () => {
  const main = finding("structure/main", "/", "body", "x");
  assert.doesNotMatch(failureMessage(report({ failing: [main] }), []), /To accept a finding/);
});
