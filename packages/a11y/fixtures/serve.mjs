// A static file server for the fixture sites: node serve.mjs <folder> <port>.
// The files are listed once at start, so a request path is only ever a key in
// that list and never part of a file path.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { basename, extname, join, resolve } from "node:path";

const [root = ".", port = "4173"] = process.argv.slice(2);
const base = resolve(root);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

const files = new Map();
for (const name of readdirSync(base, { recursive: true, encoding: "utf8" })) {
  const path = join(base, name);
  if (statSync(path).isFile()) files.set(`/${name.replaceAll("\\", "/")}`, path);
}

// /about is about.html or about/index.html, with or without a trailing slash.
const find = (path) =>
  files.get(path) ??
  files.get(`${path}.html`) ??
  files.get(`${path.replace(/\/$/, "")}/index.html`);

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  // The file names are raw (/søk.html) and the request path is percent-encoded.
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // A stray % stays as it is and finds no file.
  }
  const file = find(path);
  if (!file) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }
  // Some preview servers answer 404 for 404.html, so this one does too.
  const status = basename(file) === "404.html" ? 404 : 200;
  response.writeHead(status, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
  });
  response.end(readFileSync(file));
}).listen(Number(port), () => {
  console.log(`Serving ${base} on http://localhost:${port}`);
});
