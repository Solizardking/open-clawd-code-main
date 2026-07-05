#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { access, lstat, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const DEFAULT_INPUT = "data/skills";
const DEFAULT_DATASET_NAME = "solana-private-datasets";
const DEFAULT_HF_DATASET_REPO_ID = "solanaclawd/solana-private-datasets";
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_CHUNK_CHARS = 5_500;
const DEFAULT_EXAMPLES_PER_CHUNK = 3;
const MAX_LABEL_LENGTH = 63;
const JSONL_EXTS = new Set([".jsonl", ".ndjson"]);
const TEXT_EXTS = new Set([".txt", ".md", ".mdx", ".csv", ".tsv", ".json"]);
const DOCUMENT_AI_MIME_BY_EXT = new Map([
  [".pdf", "application/pdf"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".tif", "image/tiff"],
  [".tiff", "image/tiff"],
  [".gif", "image/gif"],
  [".bmp", "image/bmp"],
  [".webp", "image/webp"],
]);
const SKIP_DIRS = new Set([
  ".git",
  ".next",
  ".vercel",
  "coverage",
  "dist",
  "node_modules",
  "target",
]);

function envValue(name) {
  const value = process.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function envFlag(name) {
  const value = envValue(name)?.toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

function hasArg(name) {
  return process.argv.includes(name);
}

function readArg(name, fallback = undefined) {
  const prefix = `${name}=`;
  for (let i = 2; i < process.argv.length; i += 1) {
    const arg = process.argv[i];
    if (arg === name) return process.argv[i + 1] ?? fallback;
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
  }
  return fallback;
}

function readAllArgs(name) {
  const values = [];
  const prefix = `${name}=`;
  for (let i = 2; i < process.argv.length; i += 1) {
    const arg = process.argv[i];
    if (arg === name && process.argv[i + 1]) {
      values.push(process.argv[i + 1]);
      i += 1;
    } else if (arg.startsWith(prefix)) {
      values.push(arg.slice(prefix.length));
    }
  }
  return values;
}

function usage() {
  console.log(`Usage:
  npm run dataset:build -- --input data/skills --dataset-name zk-router-skills
  npm run dataset:upload -- --input ./docs --repo-id <namespace>/<dataset>

Options:
  --input <path>              Input file or directory. Can be repeated. Default: ${DEFAULT_INPUT}
  --out <path>                Output folder. Default: data/hf-upload/<dataset-name>
  --dataset-name <name>       Local dataset name. Default: ${DEFAULT_DATASET_NAME}
  --repo-id <namespace/name>  Hugging Face dataset repo. Or set HF_DATASET_REPO_ID.
  --upload                    Create/upload to Hugging Face with the hf CLI.
  --large-upload              Use hf upload-large-folder for resumable uploads.
  --private                   Create the HF dataset repo as private.
  --path-in-repo <path>       Remote path for hf upload. Default: .
  --commit-message <text>     HF commit message.
  --max-records <n>           Stop after n output records.
  --chunk-chars <n>           Text chunk size for generated examples. Default: ${DEFAULT_CHUNK_CHARS}
  --examples-per-chunk <n>    Gemini examples per text chunk. Default: ${DEFAULT_EXAMPLES_PER_CHUNK}
  --docai / --no-docai        Force or disable Document AI extraction for PDFs/images.
  --gemini / --no-gemini      Force or disable Gemini example generation.
  --force                     Remove an existing output folder before writing.
  --dry-run                   Print upload commands without running hf.
  --help                      Show this help.

Environment:
  DOCUMENT_AI_PROCESSOR_URL or DOCUMENT_AI_PROJECT_ID/DOCUMENT_AI_LOCATION/DOCUMENT_AI_PROCESSOR_ID
  GOOGLE_OAUTH_ACCESS_TOKEN, GOOGLE_ACCESS_TOKEN, GOOGLE_VERTEX_API_KEY, GOOGLE_AGENT_API_KEY,
  GOOGLE_API_KEY, GOOGLE_GEN_LANGUAGE_API_KEY, GEMINI_API_KEY
  VERTEX_SERVICE_ACCOUNT or GOOGLE_VERTEX_SERVICE_ACCOUNT for optional gcloud service-account impersonation
  GEMINI_MODEL, GEMINI_API_KEY or GOOGLE_GEN_LANGUAGE_API_KEY
  HF_TOKEN or an existing "hf auth login" session
  HF_DATASET_REPO_ID`);
}

function parsePositiveInt(value, fallback) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

function slugify(value) {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || DEFAULT_DATASET_NAME;
}

function shellQuote(value) {
  if (/^[A-Za-z0-9_./:@=-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function commandLine(command, args) {
  return [command, ...args].map(shellQuote).join(" ");
}

function secretValues() {
  return [
    envValue("GOOGLE_VERTEX_API_KEY"),
    envValue("GOOGLE_AGENT_API_KEY"),
    envValue("GOOGLE_API_KEY"),
    envValue("GOOGLE_GEN_LANGUAGE_API_KEY"),
    envValue("GEMINI_API_KEY"),
    envValue("MAPS_API_KEY"),
    envValue("GOOGLE_OAUTH_ACCESS_TOKEN"),
    envValue("GOOGLE_ACCESS_TOKEN"),
    envValue("HF_TOKEN"),
  ].filter((value) => typeof value === "string" && value.length >= 8);
}

function redact(value) {
  let output = String(value);
  for (const secret of secretValues()) {
    output = output.split(secret).join("[redacted]");
  }
  return output.replace(/([?&](?:key|access_token|token)=)[^&\s]+/gi, "$1[redacted]");
}

function safeLabel(value) {
  const cleaned = String(value)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[^a-z]+/, "a")
    .replace(/-+/g, "-")
    .slice(0, MAX_LABEL_LENGTH)
    .replace(/-+$/g, "");
  return cleaned || "unknown";
}

function repoUrl(repoId) {
  return `https://huggingface.co/datasets/${repoId}`;
}

function buildOptions() {
  const datasetName = slugify(readArg("--dataset-name", envValue("HF_DATASET_NAME") ?? DEFAULT_DATASET_NAME));
  const inputArgs = readAllArgs("--input");
  const inputs = inputArgs.length > 0 ? inputArgs : [envValue("DATASET_INPUT_DIR") ?? DEFAULT_INPUT];
  const out = readArg("--out", envValue("HF_DATASET_OUTPUT_DIR") ?? path.join("data", "hf-upload", datasetName));
  const repoId = readArg("--repo-id", envValue("HF_DATASET_REPO_ID") ?? DEFAULT_HF_DATASET_REPO_ID);
  const pathInRepo = readArg("--path-in-repo", envValue("HF_DATASET_PATH_IN_REPO") ?? ".");
  const upload = hasArg("--upload") || envFlag("HF_UPLOAD");
  const largeUpload = hasArg("--large-upload") || envFlag("HF_LARGE_UPLOAD");
  const force = hasArg("--force") || envFlag("DATASET_PIPELINE_FORCE");
  const dryRun = hasArg("--dry-run") || envFlag("HF_DRY_RUN");
  const privateRepo = hasArg("--private") || envFlag("HF_PRIVATE");
  const noDocAi = hasArg("--no-docai") || envFlag("DOCUMENT_AI_DISABLED");
  const forceDocAi = hasArg("--docai") || envFlag("DOCUMENT_AI_REQUIRED");
  const noGemini = hasArg("--no-gemini") || envFlag("GEMINI_DISABLED");
  const forceGemini = hasArg("--gemini") || envFlag("GEMINI_REQUIRED");
  return {
    datasetName,
    inputs,
    outputDir: out,
    repoId,
    pathInRepo,
    upload,
    largeUpload,
    force,
    dryRun,
    privateRepo,
    noDocAi,
    forceDocAi,
    noGemini,
    forceGemini,
    chunkChars: parsePositiveInt(readArg("--chunk-chars", envValue("DATASET_CHUNK_CHARS")), DEFAULT_CHUNK_CHARS),
    examplesPerChunk: parsePositiveInt(
      readArg("--examples-per-chunk", envValue("GEMINI_EXAMPLES_PER_CHUNK")),
      DEFAULT_EXAMPLES_PER_CHUNK,
    ),
    maxRecords: parsePositiveInt(readArg("--max-records", envValue("DATASET_MAX_RECORDS")), 0),
    commitMessage:
      readArg("--commit-message", envValue("HF_COMMIT_MESSAGE")) ??
      `Upload ${datasetName} dataset from zk-router pipeline`,
  };
}

async function pathExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function isInside(childPath, parentPath) {
  const relative = path.relative(path.resolve(parentPath), path.resolve(childPath));
  return relative === "" || (!!relative && !relative.startsWith("..") && !path.isAbsolute(relative));
}

async function collectFiles(inputPaths, outputDir) {
  const files = [];
  const outputAbs = path.resolve(outputDir);

  async function visit(filePath) {
    const resolved = path.resolve(filePath);
    if (isInside(resolved, outputAbs)) return;

    const info = await lstat(resolved);
    if (info.isSymbolicLink()) return;
    if (info.isDirectory()) {
      if (SKIP_DIRS.has(path.basename(resolved))) return;
      const entries = await readdir(resolved, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith(".") && entry.name !== ".well-known") continue;
        await visit(path.join(resolved, entry.name));
      }
      return;
    }

    if (info.isFile()) files.push(resolved);
  }

  for (const input of inputPaths) {
    if (!(await pathExists(input))) {
      throw new Error(`input path does not exist: ${input}`);
    }
    await visit(input);
  }

  return Array.from(new Set(files)).sort();
}

function extension(filePath) {
  return path.extname(filePath).toLowerCase();
}

function relativeSource(filePath) {
  return path.relative(process.cwd(), filePath) || path.basename(filePath);
}

function createRecordMetadata(filePath, extra = {}) {
  return {
    source_file: relativeSource(filePath),
    source_sha256: fileShaCache.get(filePath) ?? null,
    pipeline: "zk-router-dataset-upload",
    ...extra,
  };
}

const fileShaCache = new Map();

async function sha256File(filePath) {
  const hash = createHash("sha256");
  await new Promise((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", resolve);
  });
  const digest = hash.digest("hex");
  fileShaCache.set(filePath, digest);
  return digest;
}

async function readJsonlRecords(filePath, pushRecord) {
  const input = createReadStream(filePath, { encoding: "utf8" });
  const reader = createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });
  let lineNumber = 0;
  let records = 0;

  try {
    for await (const line of reader) {
      if (!line.trim()) continue;
      lineNumber += 1;
      try {
        const parsed = JSON.parse(line);
        const normalized = normalizeJsonlRecord(parsed, filePath, lineNumber);
        if (normalized) {
          if (!pushRecord(normalized)) break;
          records += 1;
        }
      } catch (err) {
        throw new Error(`${relativeSource(filePath)}:${lineNumber} is not valid JSONL: ${err.message}`);
      }
    }
  } finally {
    reader.close();
    input.destroy();
  }

  return records;
}

function objectMetadata(value) {
  if (value?.metadata && typeof value.metadata === "object" && !Array.isArray(value.metadata)) {
    return value.metadata;
  }
  return {};
}

function normalizeJsonlRecord(value, filePath, lineNumber) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {
      text: String(value ?? ""),
      metadata: createRecordMetadata(filePath, { source_line: lineNumber }),
    };
  }

  const metadata = createRecordMetadata(filePath, {
    ...objectMetadata(value),
    source_line: lineNumber,
  });

  if (Array.isArray(value.messages)) {
    return {
      messages: value.messages,
      metadata,
    };
  }

  if (typeof value.instruction === "string" && typeof value.output === "string") {
    return {
      instruction: value.instruction,
      input: typeof value.input === "string" ? value.input : "",
      output: value.output,
      metadata,
    };
  }

  if (typeof value.prompt === "string" && typeof value.completion === "string") {
    return {
      instruction: value.prompt,
      input: "",
      output: value.completion,
      metadata,
    };
  }

  if (typeof value.text === "string") {
    return {
      text: value.text,
      metadata,
    };
  }

  return {
    record: value,
    metadata,
  };
}

function buildDocumentAiUrl() {
  const directUrl = normalizeUrlCandidate(envValue("DOCUMENT_AI_PROCESSOR_URL") || envValue("GOOGLE_DOCS_URL"));
  if (directUrl) return directUrl;
  const projectId = envValue("DOCUMENT_AI_PROJECT_ID") || envValue("GOOGLE_CLOUD_PROJECT");
  const location = envValue("DOCUMENT_AI_LOCATION") || "us";
  const processorId = envValue("DOCUMENT_AI_PROCESSOR_ID");
  const processorVersionId = envValue("DOCUMENT_AI_PROCESSOR_VERSION_ID");

  if (!projectId || !processorId) return null;

  const base = `https://${location}-documentai.googleapis.com/v1/projects/${projectId}/locations/${location}/processors/${processorId}`;
  return processorVersionId ? `${base}/processorVersions/${processorVersionId}:process` : `${base}:process`;
}

function googleApiKey() {
  return (
    envValue("GOOGLE_VERTEX_API_KEY") ||
    envValue("GOOGLE_AGENT_API_KEY") ||
    envValue("GOOGLE_API_KEY") ||
    envValue("GOOGLE_GEN_LANGUAGE_API_KEY") ||
    envValue("GEMINI_API_KEY") ||
    null
  );
}

function geminiApiKey() {
  return (
    envValue("GEMINI_API_KEY") ||
    envValue("GOOGLE_GEN_LANGUAGE_API_KEY") ||
    envValue("GOOGLE_API_KEY") ||
    envValue("GOOGLE_AGENT_API_KEY") ||
    envValue("GOOGLE_VERTEX_API_KEY") ||
    null
  );
}

function normalizeUrlCandidate(value) {
  if (!value) return null;
  const trimmed = value.trim();
  const urlMatch = trimmed.match(/https:\/\/[^\s)\]]+/);
  return urlMatch ? urlMatch[0] : trimmed;
}

function getConfiguredServiceAccount() {
  return envValue("VERTEX_SERVICE_ACCOUNT") || envValue("GOOGLE_VERTEX_SERVICE_ACCOUNT");
}

function runGcloudToken(args) {
  const result = spawnSync("gcloud", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (result.status === 0 && result.stdout.trim()) return result.stdout.trim();
  return null;
}

function getGcloudAccessToken() {
  const serviceAccount = getConfiguredServiceAccount();
  if (serviceAccount) {
    const impersonated = runGcloudToken(["auth", "print-access-token", "--impersonate-service-account", serviceAccount]);
    if (impersonated) return impersonated;
  }

  return runGcloudToken(["auth", "application-default", "print-access-token"]) || runGcloudToken(["auth", "print-access-token"]);
}

function documentAiAuthHeaders() {
  const token =
    envValue("GOOGLE_OAUTH_ACCESS_TOKEN") ||
    envValue("GOOGLE_ACCESS_TOKEN") ||
    envValue("GCLOUD_ACCESS_TOKEN") ||
    getGcloudAccessToken();
  if (token) return { Authorization: `Bearer ${token}` };
  return {};
}

async function processWithDocumentAi(filePath, datasetName) {
  const processorUrl = buildDocumentAiUrl();
  if (!processorUrl) {
    throw new Error(
      "Document AI input requires DOCUMENT_AI_PROCESSOR_URL or DOCUMENT_AI_PROJECT_ID plus DOCUMENT_AI_PROCESSOR_ID",
    );
  }

  const mimeType = DOCUMENT_AI_MIME_BY_EXT.get(extension(filePath));
  const content = await readFile(filePath);
  const url = new URL(processorUrl);
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json; charset=utf-8",
    ...documentAiAuthHeaders(),
  };
  if (!headers.Authorization) {
    const key = googleApiKey();
    if (!key) {
      throw new Error(
        "Document AI requires GOOGLE_OAUTH_ACCESS_TOKEN, GOOGLE_ACCESS_TOKEN, VERTEX_SERVICE_ACCOUNT/GOOGLE_VERTEX_SERVICE_ACCOUNT for gcloud impersonation, GOOGLE_VERTEX_API_KEY, GOOGLE_AGENT_API_KEY, GOOGLE_API_KEY, GOOGLE_GEN_LANGUAGE_API_KEY, or GEMINI_API_KEY",
      );
    }
    url.searchParams.set("key", key);
  }

  const body = {
    skipHumanReview: true,
    rawDocument: {
      mimeType,
      content: content.toString("base64"),
    },
    labels: {
      pipeline: "zk-router",
      dataset: safeLabel(datasetName),
      source: safeLabel(path.basename(filePath)),
    },
  };

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const responseText = await response.text();
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch {
    parsed = { raw: responseText };
  }

  if (!response.ok) {
    const errorText = summarizeApiError(parsed);
    throw new Error(`Document AI failed for ${relativeSource(filePath)} (${response.status}): ${redact(errorText)}`);
  }

  const text = parsed?.document?.text;
  if (typeof text !== "string" || !text.trim()) {
    throw new Error(`Document AI returned no text for ${relativeSource(filePath)}`);
  }

  return text;
}

function summarizeApiError(json) {
  if (!json) return "empty response";
  if (typeof json.error?.message === "string") return json.error.message;
  if (typeof json.message === "string") return json.message;
  if (typeof json.raw === "string") return json.raw.slice(0, 500);
  return JSON.stringify(json).slice(0, 500);
}

function chunkText(text, chunkChars) {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\n{4,}/g, "\n\n").trim();
  if (!normalized) return [];
  if (normalized.length <= chunkChars) return [normalized];

  const chunks = [];
  let offset = 0;
  while (offset < normalized.length) {
    const hardEnd = Math.min(offset + chunkChars, normalized.length);
    let end = hardEnd;
    const boundary = normalized.lastIndexOf("\n\n", hardEnd);
    if (boundary > offset + chunkChars * 0.55) end = boundary;
    chunks.push(normalized.slice(offset, end).trim());
    offset = end;
  }
  return chunks.filter(Boolean);
}

async function generateGeminiExamples(chunk, filePath, chunkIndex, options) {
  const apiKey = geminiApiKey();
  if (!apiKey) {
    if (options.forceGemini) {
      throw new Error(
        "GEMINI_API_KEY, GOOGLE_GEN_LANGUAGE_API_KEY, GOOGLE_API_KEY, GOOGLE_AGENT_API_KEY, or GOOGLE_VERTEX_API_KEY is required",
      );
    }
    return [];
  }

  const model = envValue("GEMINI_MODEL") || DEFAULT_GEMINI_MODEL;
  const url = new URL(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`);
  url.searchParams.set("key", apiKey);
  const prompt = `Create ${options.examplesPerChunk} high-quality instruction tuning records from the source text.
Return only a JSON array. Each item must have string fields "instruction", "input", and "output".
The examples must be factual, grounded only in the source text, and useful for a developer or researcher.

Source file: ${relativeSource(filePath)}
Source text:
${chunk}`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: Number(envValue("GEMINI_TEMPERATURE") ?? "0.2"),
        responseMimeType: "application/json",
      },
    }),
  });

  const responseText = await response.text();
  let parsed = null;
  try {
    parsed = responseText ? JSON.parse(responseText) : null;
  } catch {
    parsed = { raw: responseText };
  }

  if (!response.ok) {
    const errorText = summarizeApiError(parsed);
    throw new Error(`Gemini failed for ${relativeSource(filePath)} (${response.status}): ${redact(errorText)}`);
  }

  const text = parsed?.candidates?.[0]?.content?.parts
    ?.map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("\n")
    .trim();
  if (!text) return [];

  const records = parseJsonArray(text).map((item, index) => ({
    instruction: String(item.instruction ?? "").trim(),
    input: String(item.input ?? "").trim(),
    output: String(item.output ?? "").trim(),
    metadata: createRecordMetadata(filePath, {
      generated_by: "gemini",
      gemini_model: model,
      source_chunk: chunkIndex,
      example_index: index + 1,
    }),
  }));

  return records.filter((record) => record.instruction && record.output);
}

function parseJsonArray(text) {
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    const start = text.indexOf("[");
    const end = text.lastIndexOf("]");
    if (start === -1 || end === -1 || end <= start) return [];
    const parsed = JSON.parse(text.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : [];
  }
}

async function buildTextRecords(filePath, text, options, pushRecord) {
  const chunks = chunkText(text, options.chunkChars);
  let produced = 0;

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    const useGemini = !options.noGemini && (options.forceGemini || Boolean(geminiApiKey()));
    const generated = useGemini ? await generateGeminiExamples(chunk, filePath, i + 1, options) : [];

    if (generated.length > 0) {
      for (const record of generated) {
        if (!pushRecord(record)) return produced;
        produced += 1;
      }
    } else {
      if (!pushRecord({
        text: chunk,
        metadata: createRecordMetadata(filePath, {
          source_chunk: i + 1,
          generated_by: "none",
        }),
      })) return produced;
      produced += 1;
    }
  }

  return produced;
}

function shouldStop(records, options) {
  return options.maxRecords > 0 && records.length >= options.maxRecords;
}

async function writeJsonl(filePath, records) {
  const content = records.map((record) => JSON.stringify(record)).join("\n");
  await writeFile(filePath, `${content}\n`, "utf8");
}

function datasetCard(options, manifest) {
  const repoLine = options.repoId ? `Hugging Face repo: ${repoUrl(options.repoId)}` : "Hugging Face repo: not configured";
  return `---
license: mit
language:
- en
task_categories:
- text-generation
pretty_name: ${options.datasetName}
---

# ${options.datasetName}

${repoLine}

This dataset was built by \`scripts/dataset-upload-pipeline.mjs\` in zk-router.
The pipeline normalizes JSONL records, extracts text from PDFs/images through Google Document AI when configured, optionally creates instruction records with Gemini, and uploads the prepared folder with the Hugging Face \`hf\` CLI.

## Files

- \`data/train.jsonl\` - normalized records.
- \`manifest.json\` - source file and pipeline metadata.

## Schema

Records preserve compatible source schemas where possible:

- \`instruction\`, \`input\`, \`output\`, \`metadata\`
- \`messages\`, \`metadata\`
- \`text\`, \`metadata\`
- \`record\`, \`metadata\`

## Build Summary

- Generated at: ${manifest.generatedAt}
- Records: ${manifest.records}
- Source files: ${manifest.sourceFiles.length}
- Document AI: ${manifest.documentAi.enabled ? "enabled" : "disabled"}
- Gemini: ${manifest.gemini.enabled ? manifest.gemini.model : "disabled"}
`;
}

async function prepareOutput(options) {
  if (await pathExists(options.outputDir)) {
    if (!options.force) {
      throw new Error(`output folder already exists: ${options.outputDir}. Pass --force to replace it.`);
    }
    await rm(options.outputDir, { recursive: true, force: true });
  }
  await mkdir(path.join(options.outputDir, "data"), { recursive: true });
}

async function buildDataset(options) {
  await prepareOutput(options);
  const files = await collectFiles(options.inputs, options.outputDir);
  const records = [];
  const sourceSummaries = [];
  let documentAiUsed = false;
  let geminiUsed = false;

  const pushRecord = (record) => {
    if (shouldStop(records, options)) return false;
    records.push(record);
    return true;
  };

  for (const filePath of files) {
    if (shouldStop(records, options)) break;

    await sha256File(filePath);
    const ext = extension(filePath);
    let produced = 0;
    let mode = "ignored";

    if (JSONL_EXTS.has(ext)) {
      mode = "jsonl";
      produced = await readJsonlRecords(filePath, pushRecord);
    } else if (TEXT_EXTS.has(ext)) {
      mode = "text";
      const text = await readFile(filePath, "utf8");
      produced = await buildTextRecords(filePath, text, options, pushRecord);
      geminiUsed = geminiUsed || (!options.noGemini && Boolean(geminiApiKey()));
    } else if (DOCUMENT_AI_MIME_BY_EXT.has(ext)) {
      if (options.noDocAi) {
        mode = "skipped-document-ai-disabled";
      } else if (!options.forceDocAi && !buildDocumentAiUrl()) {
        mode = "skipped-document-ai-not-configured";
      } else {
        mode = "document-ai";
        const text = await processWithDocumentAi(filePath, options.datasetName);
        documentAiUsed = true;
        produced = await buildTextRecords(filePath, text, options, pushRecord);
        geminiUsed = geminiUsed || (!options.noGemini && Boolean(geminiApiKey()));
      }
    }

    sourceSummaries.push({
      path: relativeSource(filePath),
      mode,
      records: produced,
      sha256: fileShaCache.get(filePath),
    });
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    datasetName: options.datasetName,
    records: records.length,
    inputs: options.inputs,
    outputDir: options.outputDir,
    sourceFiles: sourceSummaries,
    documentAi: {
      enabled: documentAiUsed,
      processorUrl: buildDocumentAiUrl() ? redact(new URL(buildDocumentAiUrl()).origin + new URL(buildDocumentAiUrl()).pathname) : null,
      auth: documentAiUsed
        ? envValue("GOOGLE_OAUTH_ACCESS_TOKEN") || envValue("GOOGLE_ACCESS_TOKEN") || envValue("GCLOUD_ACCESS_TOKEN")
          ? "oauth-token"
          : getConfiguredServiceAccount()
            ? "gcloud-impersonation-or-api-key"
            : "api-key"
        : null,
    },
    gemini: {
      enabled: geminiUsed,
      model: geminiUsed ? envValue("GEMINI_MODEL") || DEFAULT_GEMINI_MODEL : null,
    },
    huggingFace: {
      repoId: options.repoId ?? null,
      pathInRepo: options.pathInRepo,
      largeUpload: options.largeUpload,
      private: options.privateRepo,
    },
  };

  await writeJsonl(path.join(options.outputDir, "data", "train.jsonl"), records);
  await writeFile(path.join(options.outputDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  await writeFile(path.join(options.outputDir, "README.md"), datasetCard(options, manifest), "utf8");

  return manifest;
}

function runHf(command, args, options) {
  if (options.dryRun) {
    console.log(`$ ${commandLine(command, args)}`);
    return;
  }

  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: {
      ...process.env,
      HF_XET_HIGH_PERFORMANCE: envValue("HF_XET_HIGH_PERFORMANCE") || "1",
    },
  });

  if (result.error) {
    throw new Error(`failed to run ${command}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${commandLine(command, args)} failed with exit code ${result.status}`);
  }
}

function uploadDataset(options) {
  if (!options.repoId) {
    throw new Error("set --repo-id <namespace/name> or HF_DATASET_REPO_ID before using --upload");
  }

  const createArgs = ["repos", "create", options.repoId, "--type", "dataset", "--exist-ok"];
  if (options.privateRepo) createArgs.push("--private");
  runHf("hf", createArgs, options);

  if (options.largeUpload) {
    runHf("hf", ["upload-large-folder", options.repoId, options.outputDir, "--type", "dataset"], options);
  } else {
    runHf("hf", [
      "upload",
      options.repoId,
      options.outputDir,
      options.pathInRepo,
      "--type",
      "dataset",
      "--commit-message",
      options.commitMessage,
    ], options);
  }
}

async function main() {
  if (hasArg("--help") || hasArg("-h")) {
    usage();
    return;
  }

  const options = buildOptions();
  const manifest = await buildDataset(options);
  console.log(`Built ${manifest.records} records in ${options.outputDir}`);
  console.log(`Sources: ${manifest.sourceFiles.length}`);

  if (options.upload) {
    uploadDataset(options);
    if (options.dryRun) {
      console.log(`Dry-run upload commands prepared for ${repoUrl(options.repoId)}`);
    } else {
      console.log(`Uploaded dataset to ${repoUrl(options.repoId)}`);
    }
  } else {
    console.log("Upload skipped. Pass --upload and --repo-id, or set HF_UPLOAD=1 and HF_DATASET_REPO_ID.");
  }
}

const isDirectRun = process.argv[1]
  ? fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
  : false;

if (isDirectRun) {
  main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(redact(message));
    process.exitCode = 1;
  });
}
