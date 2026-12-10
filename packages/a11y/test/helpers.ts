import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const cli = join(packageRoot, "node_modules", "@playwright", "test", "cli.js");

// A probe lives inside the package folder so its files resolve
// @playwright/test from the package's own node_modules.
export function probe(files: Record<string, string>): string {
  const base = join(packageRoot, "test", ".tmp");
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, "probe-"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

export function playwright(
  dir: string,
  args: string[] = [],
): { status: number | null; stdout: string; output: string } {
  const env = { ...process.env };
  delete env.CI;
  delete env.GITHUB_ACTIONS;
  const result = spawnSync(process.execPath, [cli, "test", ...args], {
    cwd: dir,
    encoding: "utf8",
    env,
  });
  return {
    status: result.status,
    stdout: result.stdout,
    output: `${result.stdout}\n${result.stderr}`,
  };
}

export function cleanup(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}
