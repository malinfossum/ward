import { readFileSync } from "node:fs";

// The Playwright this package's fixture suite last passed on is the one it
// installs for itself. package.json ships in the tarball, so the built package
// reads the same line.
export function testedPlaywright(): string {
  const text = readFileSync(new URL("../package.json", import.meta.url), "utf8");
  const pkg = JSON.parse(text) as { devDependencies: Record<string, string> };
  return pkg.devDependencies["@playwright/test"] ?? "";
}

const majorMinor = (version: string): [number, number] => {
  const [major = "0", minor = "0"] = version.split(".");
  return [Number(major), Number(minor)];
};

// The peer range lets a repo run a newer Playwright than the fixture suite
// has seen. That is allowed and worth one line.
export function versionWarning(running: string, tested: string = testedPlaywright()): string[] {
  const [runMajor, runMinor] = majorMinor(running);
  const [testedMajor, testedMinor] = majorMinor(tested);
  const newer = runMajor > testedMajor || (runMajor === testedMajor && runMinor > testedMinor);
  if (!newer) return [];
  return [
    `This repo runs Playwright ${running}. The fixture suite of ward-a11y last passed on ${tested}, so a check may behave differently until the package catches up.`,
  ];
}
