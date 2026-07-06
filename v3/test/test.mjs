import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.resolve(testDir, "../src/index.mjs");

const { stdout, stderr } = await execFileAsync(process.execPath, [cliPath, "--help"], {
  timeout: 5_000,
});

assert.equal(stderr, "");
assert.match(stdout, /OPEN CLAWD v3/);
assert.match(stdout, /USAGE:/);
assert.match(stdout, /COMMANDS/);

console.log("v3 CLI smoke test passed");
