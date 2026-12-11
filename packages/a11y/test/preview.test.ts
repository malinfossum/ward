import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { packageRoot } from "./helpers.ts";

const script = join(packageRoot, "src", "preview.ts");
const encode = (build: string): string => Buffer.from(build, "utf8").toString("base64url");

// A folder with a package.json whose preview script says it ran and exits 3.
function site(): string {
  const dir = mkdtempSync(join(tmpdir(), "ward-a11y-preview-"));
  const preview = "node -e \"console.log('preview ran'); process.exit(3)\"";
  writeFileSync(join(dir, "package.json"), JSON.stringify({ scripts: { preview } }));
  return dir;
}

const run = (dir: string, args: string[]) =>
  spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: "utf8" });

test("a missing build folder is refused in the setup's own words, and no preview starts", () => {
  const dir = site();
  try {
    const result = run(dir, [encode("dist")]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(
      result.stderr,
      /ward-a11y cannot start: The build folder dist does not exist\. Run "npm run build" first\./,
    );
    assert.doesNotMatch(result.stdout, /preview ran/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("with the build folder there it runs npm run preview and passes its exit code on", () => {
  const dir = site();
  try {
    mkdirSync(join(dir, "dist"));
    const result = run(dir, [encode("dist")]);
    assert.match(result.stdout, /preview ran/);
    assert.equal(result.status, 3, result.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("without the build folder argument it stops and says who passes it", () => {
  const dir = site();
  try {
    const result = run(dir, []);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /defineA11yConfig\(\) passes it/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
