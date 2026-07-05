#!/usr/bin/env node

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_MODEL = "liquid/lfm-2.5-1.2b-instruct:free";
const DEFAULT_PROMPT =
  "OpenRouter Input Output Logging verification. Reply with exactly: logging-verification-ok";

function readArg(name) {
  const prefix = `${name}=`;
  const idx = process.argv.findIndex((arg) => arg === name || arg.startsWith(prefix));
  if (idx === -1) return undefined;
  const arg = process.argv[idx];
  if (arg.startsWith(prefix)) return arg.slice(prefix.length);
  return process.argv[idx + 1];
}

function hasFlag(name) {
  return process.argv.includes(name);
}

function trimSlash(value) {
  return value.replace(/\/+$/, "");
}

function joinUrl(baseUrl, path) {
  return `${trimSlash(baseUrl)}${path}`;
}

function getBaseUrl() {
  return (
    readArg("--base-url") ||
    process.env.CLAWDROUTER_OPENROUTER_BASE_URL ||
    process.env.ZKROUTER_OPENROUTER_BASE_URL ||
    process.env.OPENROUTER_BASE_URL ||
    DEFAULT_BASE_URL
  );
}

function isEuBaseUrl(baseUrl) {
  try {
    return new URL(baseUrl).host === "eu.openrouter.ai";
  } catch {
    return /(^|\/\/)eu\.openrouter\.ai(?=\/|$)/i.test(baseUrl);
  }
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "HTTP-Referer": "https://zk-router.local",
      "X-OpenRouter-Title": "zk-router logging verifier",
      "X-Title": "zk-router logging verifier",
      ...(options.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 500) };
  }
  return { ok: res.ok, status: res.status, json };
}

async function createGeneration(baseUrl) {
  const model = readArg("--model") || process.env.OPENROUTER_VERIFY_MODEL || DEFAULT_MODEL;
  const prompt = process.env.OPENROUTER_VERIFY_PROMPT || DEFAULT_PROMPT;
  const url = joinUrl(baseUrl, "/chat/completions");
  const { ok, status, json } = await fetchJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      max_tokens: Number(process.env.OPENROUTER_VERIFY_MAX_TOKENS ?? 24),
      temperature: 0,
    }),
  });

  if (!ok) {
    throw new Error(`test generation failed (${status}): ${summarizeError(json)}`);
  }
  const id = json?.id;
  if (typeof id !== "string" || !id) {
    throw new Error("test generation response did not include a generation id");
  }
  return { id, model, responseModel: json?.model ?? null };
}

function summarizeError(json) {
  if (!json) return "empty response";
  if (typeof json.error?.message === "string") return json.error.message;
  if (typeof json.message === "string") return json.message;
  if (typeof json.raw === "string") return json.raw;
  return JSON.stringify(json).slice(0, 500);
}

async function getGeneration(baseUrl, id) {
  const url = `${joinUrl(baseUrl, "/generation")}?id=${encodeURIComponent(id)}`;
  return fetchJson(url);
}

async function getGenerationContent(baseUrl, id) {
  const url = `${joinUrl(baseUrl, "/generation/content")}?id=${encodeURIComponent(id)}`;
  return fetchJson(url);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function retryContent(baseUrl, id) {
  const attempts = Number(process.env.OPENROUTER_VERIFY_ATTEMPTS ?? 12);
  const delayMs = Number(process.env.OPENROUTER_VERIFY_DELAY_MS ?? 5000);
  let last = null;
  for (let i = 1; i <= attempts; i += 1) {
    last = await getGenerationContent(baseUrl, id);
    if (last.ok && hasCompleteContent(last.json)) return last;
    if (!last.ok && ![404, 425, 429, 500, 502, 524, 529].includes(last.status)) break;
    if (i < attempts) await sleep(delayMs);
  }
  return last;
}

async function retryMetadata(baseUrl, id) {
  const attempts = Number(process.env.OPENROUTER_VERIFY_ATTEMPTS ?? 12);
  const delayMs = Number(process.env.OPENROUTER_VERIFY_DELAY_MS ?? 5000);
  let last = null;
  for (let i = 1; i <= attempts; i += 1) {
    last = await getGeneration(baseUrl, id);
    if (last.ok) return last;
    if (![404, 425, 429, 500, 502, 524, 529].includes(last.status)) break;
    if (i < attempts) await sleep(delayMs);
  }
  return last;
}

function describeInput(input) {
  if (typeof input?.prompt === "string") {
    return { kind: "prompt", items: 1, chars: input.prompt.length };
  }
  if (Array.isArray(input?.messages)) {
    const chars = input.messages.reduce((sum, msg) => {
      if (typeof msg === "string") return sum + msg.length;
      if (typeof msg?.content === "string") return sum + msg.content.length;
      return sum;
    }, 0);
    return { kind: "messages", items: input.messages.length, chars };
  }
  return { kind: "unknown", items: 0, chars: 0 };
}

function describeOutput(output) {
  return {
    completionChars: typeof output?.completion === "string" ? output.completion.length : 0,
    reasoningChars: typeof output?.reasoning === "string" ? output.reasoning.length : 0,
  };
}

function validateContent(json, id = "unknown") {
  const data = json?.data;
  const input = describeInput(data?.input);
  const output = describeOutput(data?.output);
  if (!data || input.chars <= 0 || output.completionChars <= 0) {
    throw new Error(
      `stored content is incomplete for ${id}: inputChars=${input.chars} completionChars=${output.completionChars} reasoningChars=${output.reasoningChars}`,
    );
  }
  return { input, output };
}

function hasCompleteContent(json) {
  try {
    validateContent(json);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  if (!process.env.OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY is required");
  }

  const baseUrl = getBaseUrl();
  if (isEuBaseUrl(baseUrl)) {
    throw new Error(
      "OpenRouter Input & Output Logging does not apply to eu.openrouter.ai; use https://openrouter.ai/api/v1",
    );
  }

  let id = readArg("--id") || process.env.OPENROUTER_VERIFY_GENERATION_ID;
  let created = null;
  if (!id && hasFlag("--create")) {
    created = await createGeneration(baseUrl);
    id = created.id;
  }

  if (!id) {
    throw new Error(
      "provide --id <generation-id> or pass --create to make a small verification generation",
    );
  }

  const metadata = await retryMetadata(baseUrl, id);
  if (!metadata.ok) {
    throw new Error(`generation metadata check failed (${metadata.status}): ${summarizeError(metadata.json)}`);
  }
  const dataRegion = metadata.json?.data?.data_region;
  if (dataRegion === "europe") {
    throw new Error("generation was routed through OpenRouter EU region, where prompt/completion logging is not stored");
  }

  const content = await retryContent(baseUrl, id);
  if (!content?.ok) {
    throw new Error(
      `generation content check failed (${content?.status ?? "no-response"}): ${summarizeError(content?.json)}`,
    );
  }

  const summary = validateContent(content.json, id);
  console.log(
    JSON.stringify(
      {
        ok: true,
        generationId: id,
        createdTestGeneration: Boolean(created),
        requestedModel: created?.model ?? null,
        responseModel: created?.responseModel ?? metadata.json?.data?.model ?? null,
        dataRegion: metadata.json?.data?.data_region ?? null,
        provider: metadata.json?.data?.provider_name ?? null,
        tokensPrompt: metadata.json?.data?.tokens_prompt ?? null,
        tokensCompletion: metadata.json?.data?.tokens_completion ?? null,
        content: summary,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(`OpenRouter logging verification failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
