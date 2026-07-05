#!/usr/bin/env node
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = join(repoRoot, ".agents", "models", "solana-ollama-models.json");

const harnessDirs = [
  ".agents",
  ".aider-desk",
  ".augment",
  ".autohand",
  ".bob",
  ".claude",
  ".codeartsdoer",
  ".codebuddy",
  ".codemaker",
  ".codestudio",
  ".commandcode",
  ".continue",
  ".cortex",
  ".crush",
  ".devin",
  ".goose",
  ".hermes",
  ".kilocode",
  ".kiro",
  ".openhands",
  ".playwright-mcp",
  ".qwen",
  ".vibe",
  "web/.agents",
  "web/.clawd",
  "web/.cursor",
];

const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const generatedAt = new Date().toISOString();
let written = 0;

for (const dir of harnessDirs) {
  const absoluteDir = join(repoRoot, dir);
  if (!existsSync(absoluteDir)) {
    await mkdir(absoluteDir, { recursive: true });
  }

  const bridge = {
    ...manifest,
    generatedAt,
    generatedBy: "scripts/install-agent-model-bridge.mjs",
    sourceManifest: relative(absoluteDir, manifestPath),
    usage: {
      openAiBaseUrl: "${ZKROUTER_BASE_URL:-http://127.0.0.1:18800}/v1",
      chatCompletionsUrl: "${ZKROUTER_BASE_URL:-http://127.0.0.1:18800}/v1/chat/completions",
      modelsUrl: "${ZKROUTER_BASE_URL:-http://127.0.0.1:18800}/v1/models"
    }
  };

  await writeFile(join(absoluteDir, "clawd-models.json"), `${JSON.stringify(bridge, null, 2)}\n`);
  written += 1;
}

console.log(`Installed Clawd Ollama model bridge into ${written} agent harness directories.`);
