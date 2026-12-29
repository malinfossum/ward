import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { packageRoot } from "./helpers.ts";

const npmCli = process.env.npm_execpath;
const pkg = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));

function npm(args: string[]) {
  return spawnSync(process.execPath, [npmCli ?? "", ...args], {
    cwd: packageRoot,
    encoding: "utf8",
  });
}

// CI runs the unit tests before the build, so this test builds first. A dry run
// on a folder without dist would otherwise pass on a tarball with no code in it.
test("the tarball holds dist, the README, the license and package.json, and nothing else", {
  skip: npmCli ? false : "run through npm test",
  timeout: 120_000,
}, () => {
  const built = npm(["run", "build"]);
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const packed = npm(["pack", "--dry-run", "--json", "--ignore-scripts"]);
  assert.equal(packed.status, 0, packed.stderr);
  const [{ files }] = JSON.parse(packed.stdout) as [{ files: { path: string }[] }];
  const paths = files.map((file) => file.path);
  for (const path of paths) {
    assert.match(path, /^(dist\/.+|README\.md|LICENSE|package\.json)$/, path);
  }
  for (const needed of ["README.md", "LICENSE", "package.json"]) {
    assert.ok(paths.includes(needed), `the tarball has no ${needed}`);
  }
  assert.ok(paths.includes("dist/merge.js"), "the tarball has no ward-a11y-merge command");
  assert.deepEqual(pkg.bin, { "ward-a11y-merge": "dist/merge.js" });
  assert.ok(
    paths.some((path) => path.startsWith("dist/")),
    "the tarball has no dist/ file",
  );
});

test("package.json names me, says MIT, ships dist only and has Playwright as its one peer", () => {
  assert.equal(pkg.author, "Malin Fossum <malinfossum.dev@proton.me>");
  assert.equal(pkg.license, "MIT");
  assert.deepEqual(pkg.files, ["dist"]);
  assert.deepEqual(pkg.peerDependencies, { "@playwright/test": ">=1.65.0 <2" });
  assert.equal(pkg.dependencies?.["@playwright/test"], undefined);
  assert.match(pkg.devDependencies["@playwright/test"], /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.type, "module");
  assert.equal("private" in pkg, false);
  assert.deepEqual(pkg.publishConfig, { access: "public" });
  // Trusted publishing compares this with the repo that asks.
  assert.equal(pkg.repository.url, "git+https://github.com/malinfossum/ward.git");
});

test("every dependency is pinned to an exact version", () => {
  for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    assert.match(String(version), /^\d+\.\d+\.\d+$/, name);
  }
});

test("the axe packages, pixelmatch and pngjs are the only dependencies, each exact", () => {
  assert.deepEqual(pkg.dependencies, {
    "@axe-core/playwright": "4.14.1",
    "axe-core": "4.14.1",
    pixelmatch: "8.0.0",
    pngjs: "7.0.0",
  });
});

// It writes the code in dist/, so its bump waits for me like the ones above.
test("TypeScript is the version I have read", () => {
  assert.equal(pkg.devDependencies.typescript, "6.0.3");
});

test("the package's LICENSE is Ward's, byte for byte", () => {
  const own = readFileSync(join(packageRoot, "LICENSE"));
  const wards = readFileSync(join(packageRoot, "..", "..", "LICENSE"));
  assert.ok(own.equals(wards));
});
