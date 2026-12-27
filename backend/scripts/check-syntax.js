// Zero-dependency syntax check used by `npm run lint` and CI.
//
// The backend does not ship an ESLint configuration; this script runs Node's
// own parser (`node --check`) over every JavaScript file so syntax errors and
// broken imports fail fast before tests or deployment.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

const ROOTS = ["src", "tests", "scripts"];
const SKIP_DIRECTORIES = new Set([
  "node_modules",
  "coverage",
  "dist",
  "build",
]);

const collectJavaScriptFiles = (directory, files = []) => {
  if (!fs.existsSync(directory)) {
    return files;
  }

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRECTORIES.has(entry.name)) {
        collectJavaScriptFiles(path.join(directory, entry.name), files);
      }
      continue;
    }

    if (entry.isFile() && entry.name.endsWith(".js")) {
      files.push(path.join(directory, entry.name));
    }
  }

  return files;
};

const files = ROOTS.flatMap((root) =>
  collectJavaScriptFiles(path.join(backendRoot, root))
).sort();

let failed = false;

for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], {
    encoding: "utf8",
  });

  if (result.status !== 0) {
    failed = true;
    console.error(
      `Syntax check failed: ${path.relative(backendRoot, file)}`
    );
    if (result.stderr) console.error(result.stderr.trim());
  }
}

if (failed) {
  process.exitCode = 1;
} else {
  console.log(`Syntax check passed for ${files.length} backend files.`);
}
