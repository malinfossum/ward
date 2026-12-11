// Starts the repo's preview server for the a11y run, after checking that the
// build folder is there. Playwright starts the web server before the global
// setup, so without this a missing build shows only as the preview server's
// own crash.
//   node preview.js <the build folder, as base64url>
// The folder comes as base64url so nothing a repo writes in its config ever
// reaches the shell that runs this command.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { missingBuild } from "./pages.ts";

const build = Buffer.from(process.argv[2] ?? "", "base64url").toString("utf8");

if (build === "") {
  console.error("ward-a11y: the preview needs the build folder, and defineA11yConfig() passes it.");
  process.exitCode = 1;
} else if (!existsSync(resolve(build))) {
  // Playwright runs this in the config file's folder, the folder the global
  // setup resolves the build against.
  console.error(`ward-a11y cannot start: ${missingBuild(build)}`);
  process.exitCode = 1;
} else {
  // The command Playwright ran itself before this file existed, as a fixed
  // string: npm is npm.cmd on Windows, which only a shell can start, and
  // nothing from the repo is added to it.
  const child = spawn("npm run preview", { shell: true, stdio: "inherit" });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => child.kill(signal));
  }
  child.on("error", (error) => {
    console.error(`ward-a11y: npm run preview did not start: ${error.message}`);
    process.exitCode = 1;
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
}
