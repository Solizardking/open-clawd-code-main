/**
 * zk-router — HTTP Server
 *
 * OpenAI-compatible HTTP server that:
 *  1. Classifies incoming requests with the 14-dimension smart router
 *  2. Stamps every routing decision into the ZK compressed-state bucket
 *  3. Forwards to the chosen model on OpenRouter (or the configured
 *     direct provider if a key is set)
 *  4. Streams the response back to the caller
 *  5. Exposes /health, /stats, /v1/models, /v1/relay/zk, /reload-config
 *
 * On startup:
 *  - Loads `zkrouter.config.json` (or built-in defaults)
 *  - Loads/creates the user's Solana wallet
 *  - Runs the Birth bot to auto-provision a sponsored OpenRouter key
 *  - Initializes the ZK journal at `~/.zk-router/zk`
 *  - Listens on the configured port
 */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

import { route, type RoutingDecision } from "./router/index.js";
import { calculateModelCost, getFallbackChainFiltered } from "./router/selector.js";
import { DEFAULT_ROUTING_CONFIG } from "./router/config.js";
import { detectModeOverride, listModeAliases } from "./router/mode-override.js";
import {
  buildPricingMap,
  resolveAlias,
  getContextWindow,
  getModel,
  getModelRegistry,
  getRedpillApiBase,
  getFireworksApiBase,
  getOllamaApiBase,
  isOllamaEnabled,
} from "./models.js";
import { XAI_CAPABILITIES, forwardToXaiResponses, getXaiApiBase, getXaiApiKey, getXaiTimeoutMs, proxyXaiJson } from "./xai.js";
import {
  handleOpenRouterAgent,
  handleOpenRouterAnalytics,
  handleOpenRouterDelegate,
  handleOpenRouterReview,
  handleOpenRouterVideo,
} from "./openrouter-agent.js";
import { handlePerpsRequest } from "./perps.js";
import { handleNemotronTradingAgent, handleNemotronTradingChat } from "./trading-agent.js";
import { loadConfig, getConfig, getSanitizedConfig, getConfigPath, reloadConfig } from "./config.js";
import { logger } from "./logger.js";
import { loadOrCreateWallet } from "./wallet/solana.js";
import type { ClawdWallet } from "./types.js";
import { createZkService, type ZkService } from "./zk/index.js";
import { mintAttestation, verifyAttestationAsync } from "./zk/attestation.js";
import { normalizeHex32 } from "./zk/nullifier.js";
import { createStats, recordRouting, recordError, recordZkStamp, statsSummary, type RouterStats } from "./stats.js";
import { BirthService } from "./birth/index.js";
import { defaultBirthConfig, type BirthConfig } from "./birth/types.js";
import {
  createAdminState,
  handleAdminRequest,
  appendAudit,
  consumeTierOverride,
  isKillSwitchActive,
  type AdminState,
} from "./admin.js";
import { handleGateStatus, handleGateConnect, handleGateDisconnect, handleBirthProvision, checkBirthGate, checkHolderGateRequest } from "./gate.js";
import { joinUrl } from "./util/url.js";
import {
  createOpenAiSseCollector,
  endWeaveLLM,
  flushWeaveTracing,
  getWeaveTracingStatus,
  initWeaveTracing,
  recordOpenAiChatCompletion,
  recordWeaveLLMResult,
  startWeaveLLM,
  withWeaveTurn,
  type WeaveTurn,
} from "./weave-tracing.js";

// Local chat types (lightweight — full OpenAI compatibility lives in types.ts)
type ChatMessage = {
  role: "system" | "developer" | "user" | "assistant" | "tool";
  content: string | ChatContentPart[];
  name?: string;
};

type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: string } };

type ChatRequest = {
  model: string;
  models?: string[];
  messages: ChatMessage[];
  session_id?: string;
  stream?: boolean;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  tools?: unknown[];
  provider?: Record<string, unknown>;
  plugins?: unknown[];
  cache_enabled?: boolean;
  cache_ttl_seconds?: number;
  cache_clear?: boolean;
  stream_options?: Record<string, unknown>;
  [k: string]: unknown;
};

// ── Server state ────────────────────────────────────────────────────

loadConfig();

const stats: RouterStats = createStats();

let wallet: ClawdWallet | null = null;
let openRouterApiKey: string | null = process.env.OPENROUTER_API_KEY ?? null;
let birthService: BirthService | null = null;
let zk: ZkService | null = null;
type MaybeZk = ZkService | { isEnabled: () => boolean } & Record<string, unknown>;
let _zk: MaybeZk | null = null;
void _zk;

const adminState: AdminState = createAdminState();
let lastConfigReloadAt: number = 0;

const AUTO_STICKY_TTL_MS = 5 * 60 * 1000;
const autoStickySessions = new Map<string, { model: string; tier: string; reasoning: string; expiresAt: number }>();

// ── Request body helpers ───────────────────────────────────────────

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    req.on("error", reject);
  });
}

function sendError(res: ServerResponse, status: number, message: string, type = "server_error"): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: { message, type, code: status } }));
}

function sendJSON(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function activeConfig() {
  return getConfig();
}

function hashText(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function chatContentToText(content: ChatMessage["content"] | undefined): string {
  if (!content) return "";
  if (typeof content === "string") return content;
  return content
    .map((part) => (part.type === "text" ? part.text : part.image_url.url))
    .join("\n");
}

function getAutoSessionId(req: IncomingMessage, chatReq: ChatRequest): string {
  const explicit = chatReq.session_id ?? req.headers["x-session-id"];
  if (typeof explicit === "string" && explicit.trim()) return explicit.trim();
  const firstSystem = chatReq.messages.find((m) => m.role === "system" || m.role === "developer");
  const firstUser = chatReq.messages.find((m) => m.role === "user");
  return `fp:${hashText(`${chatContentToText(firstSystem?.content)}\n${chatContentToText(firstUser?.content)}`)}`;
}

function getStickyAuto(sessionId: string): { model: string; tier: string; reasoning: string } | null {
  const hit = autoStickySessions.get(sessionId);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    autoStickySessions.delete(sessionId);
    return null;
  }
  hit.expiresAt = Date.now() + AUTO_STICKY_TTL_MS;
  return hit;
}

function setStickyAuto(sessionId: string, model: string, tier: string, reasoning: string): void {
  autoStickySessions.set(sessionId, {
    model,
    tier,
    reasoning,
    expiresAt: Date.now() + AUTO_STICKY_TTL_MS,
  });
}

function envFirst(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== "") return value;
  }
  return undefined;
}

function isEuOpenRouterBaseUrl(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).host === "eu.openrouter.ai";
  } catch {
    return /(^|\/\/)eu\.openrouter\.ai(?=\/|$)/i.test(baseUrl);
  }
}

function getOpenRouterObservability() {
  const cfg = activeConfig();
  const expected = !!cfg.openRouterInputOutputLoggingExpected;
  const euRouting = isEuOpenRouterBaseUrl(cfg.openRouterBaseUrl);
  return {
    provider: "openrouter" as const,
    inputOutputLoggingExpected: expected,
    loggingEligible: !euRouting,
    reason: euRouting
      ? "OpenRouter Input & Output Logging does not apply to requests routed through eu.openrouter.ai."
      : expected
        ? "Workspace toggle must still be enabled in OpenRouter Observability settings."
        : "Workspace logging expectation is not declared for this deployment.",
    baseUrl: cfg.openRouterBaseUrl,
  };
}

function requestHeader(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return value;
}

function booleanHeader(value: boolean | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value ? "true" : "false";
}

function buildOpenRouterRequestHeaders(req: IncomingMessage, chatReq: ChatRequest): Record<string, string> {
  const headers: Record<string, string> = {};
  const cacheEnabled = requestHeader(req, "x-openrouter-cache") ?? booleanHeader(chatReq.cache_enabled);
  const cacheTtl =
    requestHeader(req, "x-openrouter-cache-ttl")
    ?? (typeof chatReq.cache_ttl_seconds === "number" ? String(chatReq.cache_ttl_seconds) : undefined);
  const cacheClear = requestHeader(req, "x-openrouter-cache-clear") ?? booleanHeader(chatReq.cache_clear);
  if (cacheEnabled) headers["X-OpenRouter-Cache"] = cacheEnabled;
  if (cacheTtl) headers["X-OpenRouter-Cache-TTL"] = cacheTtl;
  if (cacheClear) headers["X-OpenRouter-Cache-Clear"] = cacheClear;
  return headers;
}

function openRouterResponseHeaders(upstream: Response, extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  for (const name of [
    "X-Generation-Id",
    "X-OpenRouter-Cache-Status",
    "X-OpenRouter-Cache-Age",
    "X-OpenRouter-Cache-TTL",
    "X-OpenRouter-Provider",
  ]) {
    const value = upstream.headers.get(name);
    if (value) headers[name] = value;
  }
  return headers;
}

function normalizeOpenRouterBody(chatReq: ChatRequest, model: string, stream: boolean, streamOptions: Record<string, unknown>): Record<string, unknown> {
  const {
    cache_enabled: _cacheEnabled,
    cache_ttl_seconds: _cacheTtlSeconds,
    cache_clear: _cacheClear,
    ...requestBody
  } = chatReq;
  const body = { ...requestBody, ...streamOptions, model, stream } as Record<string, unknown>;
  if (model.endsWith(":nitro")) {
    body.provider = { ...((body.provider as Record<string, unknown> | undefined) ?? {}), sort: "throughput" };
  } else if (model.endsWith(":floor")) {
    body.provider = { ...((body.provider as Record<string, unknown> | undefined) ?? {}), sort: "price" };
  }
  return body;
}

function normalizeOllamaBody(chatReq: ChatRequest, model: string, stream: boolean): Record<string, unknown> {
  const {
    cache_enabled: _cacheEnabled,
    cache_ttl_seconds: _cacheTtlSeconds,
    cache_clear: _cacheClear,
    models: _models,
    plugins: _plugins,
    provider: _provider,
    session_id: _sessionId,
    stream_options: _streamOptions,
    ...requestBody
  } = chatReq;
  return { ...requestBody, model, stream };
}

function applyOpenRouterModelFallbacks(chatReq: ChatRequest, routedModel: string, tier: string, prompt: string, systemPrompt: string | undefined, maxTokens: number): void {
  if (chatReq.models?.length) return;
  if (!["SIMPLE", "MEDIUM", "COMPLEX", "REASONING"].includes(tier)) return;
  const estimatedInputTokens = Math.ceil((`${systemPrompt ?? ""} ${prompt}`).length / 4);
  const estimatedTotalTokens = estimatedInputTokens + maxTokens;
  const chain = getFallbackChainFiltered(
    tier as "SIMPLE" | "MEDIUM" | "COMPLEX" | "REASONING",
    DEFAULT_ROUTING_CONFIG.tiers,
    estimatedTotalTokens,
    getContextWindow,
  );
  const models = [routedModel, ...chain.filter((candidate) => candidate !== routedModel)];
  if (models.length > 1) chatReq.models = models;
}

function requireClawdHolder(req: IncomingMessage, res: ServerResponse): { ok: true; wallet: string } | { ok: false } {
  const gate = checkHolderGateRequest(req);
  if (!gate.ok) {
    sendError(res, gate.status, gate.reason, "clawd_gate_required");
    return { ok: false };
  }
  res.setHeader("X-Clawd-Access", "holder");
  res.setHeader("X-Clawd-Wallet", gate.wallet);
  return { ok: true, wallet: gate.wallet };
}

function extractPrompt(messages: ChatMessage[]): { prompt: string; systemPrompt: string | undefined } {
  let systemPrompt: string | undefined;
  const recent: string[] = [];
  for (const msg of messages) {
    const text = typeof msg.content === "string" ? msg.content : "";
    const role = msg.role as string;
    if (role === "system" || role === "developer") {
      systemPrompt = (systemPrompt ? systemPrompt + "\n" : "") + text;
    } else {
      recent.push(text);
    }
  }
  const contextWindow = 3;
  const tail = recent.slice(-contextWindow);
  const lastUser = tail.length > 0 ? tail[tail.length - 1]! : "";
  const ctx = tail.slice(0, -1).map((t) => t.slice(0, 500));
  const prompt = ctx.length ? `${ctx.join("\n")}\n${lastUser}` : lastUser;
  return { prompt, systemPrompt };
}

// ── OpenRouter forwarder ───────────────────────────────────────────

async function forwardToOpenRouter(
  chatReq: ChatRequest,
  model: string,
  res: ServerResponse,
  stream: boolean,
  turn?: WeaveTurn | null,
  extraHeaders: Record<string, string> = {},
): Promise<void> {
  if (!openRouterApiKey) {
    sendError(res, 503, "No OpenRouter key available — run `zk-router birth` or set OPENROUTER_API_KEY", "no_api_key");
    return;
  }
  const cfg = activeConfig();
  const url = joinUrl(cfg.openRouterBaseUrl, "/chat/completions");
  const headers: Record<string, string> = {
    "Authorization": `Bearer ${openRouterApiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "https://zk-router.local",
    "X-Title": "zk-router",
    ...extraHeaders,
  };

  // Replace the model with the resolved one. For streaming OpenRouter calls,
  // ask for the final usage chunk unless the caller has explicitly opted out
  // or provided their own stream_options.
  const streamOptions =
    stream && chatReq.stream_options === undefined
      ? { stream_options: { include_usage: true } }
      : {};
  const body = JSON.stringify(normalizeOpenRouterBody(chatReq, model, stream, streamOptions));
  const llm = startWeaveLLM(turn, { providerName: "openrouter", model, inputMessages: chatReq.messages });

  if (cfg.openRouterInputOutputLoggingExpected && isEuOpenRouterBaseUrl(cfg.openRouterBaseUrl)) {
    logger.warn("openrouter observability: Input & Output Logging expected, but openRouterBaseUrl points at eu.openrouter.ai so prompt/completion logging will be skipped by OpenRouter");
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
    const upstream = await fetch(url, { method: "POST", headers, body, signal: ctrl.signal });
    clearTimeout(timer);

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text().catch(() => "");
      endWeaveLLM(llm, new Error(`OpenRouter ${upstream.status}: ${errText.slice(0, 300)}`));
      sendError(res, upstream.status, `Upstream ${upstream.status}: ${errText.slice(0, 300)}`, "upstream_error");
      return;
    }

    if (stream && upstream.body) {
      res.writeHead(upstream.status, {
        "Content-Type": upstream.headers.get("content-type") ?? "text/event-stream",
        "Cache-Control": "no-cache",
        ...openRouterResponseHeaders(upstream),
      });
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      const collector = createOpenAiSseCollector();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          collector.push(chunk);
          res.write(chunk);
        }
      } finally {
        res.end();
      }
      const completion = collector.finish();
      recordWeaveLLMResult(llm, completion);
      endWeaveLLM(llm);
    } else {
      const text = await upstream.text();
      recordOpenAiChatCompletion(llm, text);
      endWeaveLLM(llm);
      res.writeHead(upstream.status, {
        "Content-Type": "application/json",
        "X-ZK-Router-Model": model,
        ...openRouterResponseHeaders(upstream),
      });
      res.end(text);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    endWeaveLLM(llm, err);
    if (/abort|timeout/i.test(msg)) {
      recordError(stats, { timeout: true });
      sendError(res, 504, `Upstream timeout: ${msg}`, "upstream_timeout");
    } else {
      recordError(stats);
      sendError(res, 502, `Upstream error: ${msg}`, "upstream_error");
    }
  }
}

async function forwardToRedpill(
  chatReq: ChatRequest,
  model: string,
  res: ServerResponse,
  stream: boolean,
  turn?: WeaveTurn | null,
): Promise<void> {
  const apiKey = process.env.REDPILL_API_KEY;
  if (!apiKey) {
    sendError(res, 503, "REDPILL_API_KEY is not configured", "no_api_key");
    return;
  }

  const url = `${getRedpillApiBase()}/chat/completions`;
  const headers: Record<string, string> = {
    "Authorization": `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  const body = JSON.stringify({ ...chatReq, model, stream });
  const llm = startWeaveLLM(turn, { providerName: "redpill", model, inputMessages: chatReq.messages });

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), activeConfig().timeoutMs);
    const upstream = await fetch(url, { method: "POST", headers, body, signal: ctrl.signal });
    clearTimeout(timer);

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text().catch(() => "");
      endWeaveLLM(llm, new Error(`RedPill ${upstream.status}: ${errText.slice(0, 300)}`));
      sendError(res, upstream.status, `RedPill ${upstream.status}: ${errText.slice(0, 300)}`, "upstream_error");
      return;
    }

    if (stream) {
      res.writeHead(upstream.status, {
        "Content-Type": upstream.headers.get("content-type") ?? "text/event-stream",
        "Cache-Control": "no-cache",
      });
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      const collector = createOpenAiSseCollector();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          collector.push(chunk);
          res.write(chunk);
        }
      } finally {
        res.end();
      }
      const completion = collector.finish();
      recordWeaveLLMResult(llm, completion);
      endWeaveLLM(llm);
      return;
    }

    const text = await upstream.text();
    recordOpenAiChatCompletion(llm, text);
    endWeaveLLM(llm);
    res.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      "X-ZK-Router-Model": model,
    });
    res.end(text);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    endWeaveLLM(llm, err);
    if (/abort|timeout/i.test(msg)) {
      recordError(stats, { timeout: true });
      sendError(res, 504, `RedPill timeout: ${msg}`, "upstream_timeout");
    } else {
      recordError(stats);
      sendError(res, 502, `RedPill error: ${msg}`, "upstream_error");
    }
  }
}

async function forwardToFireworks(
  chatReq: ChatRequest,
  model: string,
  res: ServerResponse,
  stream: boolean,
  turn?: WeaveTurn | null,
): Promise<void> {
  const apiKey = process.env.FIREWORKS_API_KEY;
  if (!apiKey) {
    sendError(res, 503, "FIREWORKS_API_KEY is not configured", "no_api_key");
    return;
  }

  const url = `${getFireworksApiBase()}/chat/completions`;
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  const body = JSON.stringify({ ...chatReq, model, stream });
  const llm = startWeaveLLM(turn, { providerName: "fireworks", model, inputMessages: chatReq.messages });

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), activeConfig().timeoutMs);
    const upstream = await fetch(url, { method: "POST", headers, body, signal: ctrl.signal });
    clearTimeout(timer);

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text().catch(() => "");
      endWeaveLLM(llm, new Error(`Fireworks ${upstream.status}: ${errText.slice(0, 300)}`));
      sendError(res, upstream.status, `Fireworks ${upstream.status}: ${errText.slice(0, 300)}`, "upstream_error");
      return;
    }

    if (stream) {
      res.writeHead(upstream.status, {
        "Content-Type": upstream.headers.get("content-type") ?? "text/event-stream",
        "Cache-Control": "no-cache",
      });
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      const collector = createOpenAiSseCollector();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          collector.push(chunk);
          res.write(chunk);
        }
      } finally {
        res.end();
      }
      const completion = collector.finish();
      recordWeaveLLMResult(llm, completion);
      endWeaveLLM(llm);
      return;
    }

    const text = await upstream.text();
    recordOpenAiChatCompletion(llm, text);
    endWeaveLLM(llm);
    res.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      "X-ZK-Router-Model": model,
    });
    res.end(text);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    endWeaveLLM(llm, err);
    if (/abort|timeout/i.test(msg)) {
      recordError(stats, { timeout: true });
      sendError(res, 504, `Fireworks timeout: ${msg}`, "upstream_timeout");
    } else {
      recordError(stats);
      sendError(res, 502, `Fireworks error: ${msg}`, "upstream_error");
    }
  }
}

async function forwardToOllama(
  chatReq: ChatRequest,
  model: string,
  res: ServerResponse,
  stream: boolean,
  turn?: WeaveTurn | null,
): Promise<void> {
  if (!isOllamaEnabled()) {
    sendError(res, 503, "Ollama routing is disabled", "ollama_disabled");
    return;
  }

  const url = joinUrl(getOllamaApiBase(), "/chat/completions");
  const headers: Record<string, string> = {
    Accept: stream ? "text/event-stream" : "application/json",
    "Content-Type": "application/json",
  };
  const apiKey = envFirst("ZKROUTER_OLLAMA_API_KEY", "CLAWDROUTER_OLLAMA_API_KEY", "OLLAMA_API_KEY");
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const body = JSON.stringify(normalizeOllamaBody(chatReq, model, stream));
  const llm = startWeaveLLM(turn, { providerName: "ollama", model, inputMessages: chatReq.messages });

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), activeConfig().timeoutMs);
    const upstream = await fetch(url, { method: "POST", headers, body, signal: ctrl.signal });
    clearTimeout(timer);

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text().catch(() => "");
      endWeaveLLM(llm, new Error(`Ollama ${upstream.status}: ${errText.slice(0, 300)}`));
      sendError(res, upstream.status, `Ollama ${upstream.status}: ${errText.slice(0, 300)}`, "upstream_error");
      return;
    }

    if (stream) {
      res.writeHead(upstream.status, {
        "Content-Type": upstream.headers.get("content-type") ?? "text/event-stream",
        "Cache-Control": "no-cache",
        "X-ZK-Router-Upstream": "ollama",
      });
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      const collector = createOpenAiSseCollector();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          collector.push(chunk);
          res.write(chunk);
        }
      } finally {
        res.end();
      }
      const completion = collector.finish();
      recordWeaveLLMResult(llm, completion);
      endWeaveLLM(llm);
      return;
    }

    const text = await upstream.text();
    recordOpenAiChatCompletion(llm, text);
    endWeaveLLM(llm);
    res.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      "X-ZK-Router-Model": model,
      "X-ZK-Router-Upstream": "ollama",
    });
    res.end(text);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    endWeaveLLM(llm, err);
    if (/abort|timeout/i.test(msg)) {
      recordError(stats, { timeout: true });
      sendError(res, 504, `Ollama timeout: ${msg}`, "upstream_timeout");
    } else {
      recordError(stats);
      sendError(res, 502, `Ollama error: ${msg}`, "upstream_error");
    }
  }
}

// ── ZK stamp ──────────────────────────────────────────────────────

function stampRoutingDecision(decision: RoutingDecision): { root: string; index: number } | null {
  if (!zk) return null;
  try {
    const leaf = {
      ts: Date.now(),
      tier: decision.tier,
      model: decision.model,
      confidence: Number(decision.confidence.toFixed(4)),
      costUsd: Number(decision.costEstimate.toFixed(6)),
      savedUsd: Number((decision.baselineCost - decision.costEstimate).toFixed(6)),
      reasoning: decision.reasoning.slice(0, 200),
    };
    const result = zk.recordCall(leaf);
    recordZkStamp(stats);
    return { root: result.root, index: result.index };
  } catch (err) {
    if (activeConfig().logLevel === "debug") {
      logger.debug(`zk stamp failed: ${(err as Error).message}`);
    }
    return null;
  }
}

// ── Endpoint handlers ────────────────────────────────────────────

async function handleChatCompletions(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const bodyStr = await readBody(req);
  let chatReq: ChatRequest;
  try {
    chatReq = JSON.parse(bodyStr);
  } catch {
    sendError(res, 400, "Invalid JSON body");
    return;
  }

  if (!chatReq.model) {
    sendError(res, 400, "model field is required");
    return;
  }
  if (!Array.isArray(chatReq.messages) || chatReq.messages.length === 0) {
    sendError(res, 400, "messages array is required");
    return;
  }

  const stream = !!chatReq.stream;
  const maxTokens = chatReq.max_tokens ?? 4096;
  const { prompt, systemPrompt } = extractPrompt(chatReq.messages);

  if (!prompt.trim()) {
    sendError(res, 400, "No user message found");
    return;
  }

  // Kill switch — refuse if admin has shut the router down
  if (isKillSwitchActive(adminState)) {
    appendAudit(adminState, {
      ts: Date.now(),
      tier: "BLOCKED",
      model: "n/a",
      cost: 0,
      saved: 0,
      reasoning: `kill-switch: ${adminState.killSwitchReason ?? "unspecified"}`,
      blocked: true,
    });
    sendError(res, 503, `router is disabled (kill switch: ${adminState.killSwitchReason ?? "admin"})`, "kill_switch");
    return;
  }

  const requestedModel = chatReq.model;
  let routedModel: string;
  let tier: string;
  let reasoning: string;
  let decision: RoutingDecision | null = null;
  const autoSessionId = getAutoSessionId(req, chatReq);
  if (!chatReq.session_id) chatReq.session_id = autoSessionId;

  // Admin tier override (consumes one request from the window)
  const overrideTier = consumeTierOverride(adminState);

  // Auto-routing
  const isAuto = requestedModel === "auto"
    || requestedModel === "zkrouter/auto"
    || requestedModel === "zk-router/auto";
  const isOpenRouterAuto = requestedModel === "openrouter/auto" || requestedModel === "notdiamond/auto";

  if (isAuto && overrideTier) {
    // Admin pinned a tier — route to its primary model
    const rfc = DEFAULT_ROUTING_CONFIG;
    const tierCfg = rfc.tiers[overrideTier];
    routedModel = tierCfg.primary;
    tier = overrideTier;
    reasoning = `admin-override: ${overrideTier}`;
    setStickyAuto(autoSessionId, routedModel, tier, reasoning);
    logger.info(`[${stats.requests + 1}] admin override → tier=${tier} model=${routedModel}`);
  } else if (isAuto) {
    // 1. Check for user mode override (e.g. "max mode: …", "/complex …")
    const modeOverride = detectModeOverride(prompt);
    if (modeOverride) {
      const rfc = DEFAULT_ROUTING_CONFIG;
      const tierCfg = rfc.tiers[modeOverride.tier];
      routedModel = tierCfg.primary;
      tier = modeOverride.tier;
      reasoning = `user-mode: ${modeOverride.alias}`;
      setStickyAuto(autoSessionId, routedModel, tier, reasoning);
      logger.info(`[${stats.requests + 1}] mode override → tier=${tier} model=${routedModel} | ${reasoning}`);
      // Strip the override from the prompt for the upstream call
      chatReq.messages = chatReq.messages.map((m: ChatMessage) =>
        (m.role as string) === "user"
          ? { ...m, content: modeOverride.cleanedPrompt }
          : m,
      );
    } else {
      // 2. Run the 14-dimension classifier
      const sticky = getStickyAuto(autoSessionId);
      if (sticky) {
        const costs = calculateModelCost(sticky.model, buildPricingMap(), Math.ceil((`${systemPrompt ?? ""} ${prompt}`).length / 4), maxTokens);
        routedModel = sticky.model;
        tier = sticky.tier;
        reasoning = `${sticky.reasoning} | sticky-session`;
        decision = {
          model: routedModel,
          tier: tier as RoutingDecision["tier"],
          confidence: 0.9,
          method: "rules",
          reasoning,
          costEstimate: costs.costEstimate,
          baselineCost: costs.baselineCost,
          savings: costs.savings,
        };
        logger.info(`[${stats.requests + 1}] sticky auto → ${routedModel} (${tier}) | ${reasoning}`);
      } else {
        decision = route(prompt, systemPrompt, maxTokens, {
          config: DEFAULT_ROUTING_CONFIG,
          modelPricing: buildPricingMap(),
          getContextWindow,
        });
        routedModel = decision.model;
        tier = decision.tier;
        reasoning = decision.reasoning;
        setStickyAuto(autoSessionId, routedModel, tier, reasoning);
        logger.info(`[${stats.requests + 1}] ${routedModel} (${tier}, conf=${decision.confidence.toFixed(2)}) | ${reasoning}`);
      }
    }
  } else if (isOpenRouterAuto) {
    routedModel = "openrouter/auto";
    tier = "AUTO";
    reasoning = "openrouter-auto: NotDiamond model selection with session stickiness";
    logger.info(`[${stats.requests + 1}] OpenRouter Auto session=${autoSessionId}`);
  } else {
    // Explicit model — pass through, but resolve aliases
    const resolved = resolveAlias(requestedModel) ?? requestedModel;
    routedModel = resolved;
    tier = "EXPLICIT";
    reasoning = `explicit model: ${requestedModel}`;
    logger.info(`[${stats.requests + 1}] passthrough model=${routedModel}`);
  }

  const resolvedModelEntry = getModel(routedModel);

  // Stamp the decision into ZK compressed state
  if (decision) {
    const stamp = stampRoutingDecision(decision);
    if (stamp) {
      res.setHeader("X-ZK-Router-Root", stamp.root);
      res.setHeader("X-ZK-Router-Index", String(stamp.index));
      res.setHeader("X-ClawdRouter-ZK-Root", stamp.root);
      res.setHeader("X-ClawdRouter-ZK-Index", String(stamp.index));
    }
    res.setHeader("X-ZK-Router-Model", routedModel);
    res.setHeader("X-ZK-Router-Tier", tier);
    res.setHeader("X-ZK-Router-Session", autoSessionId);
    res.setHeader("X-ZK-Router-Savings", `${(decision.savings * 100).toFixed(0)}%`);
    res.setHeader("X-ZK-Router-Reasoning", reasoning.slice(0, 200));
    recordRouting(stats, decision);
    appendAudit(adminState, {
      ts: Date.now(),
      tier: decision.tier,
      model: decision.model,
      cost: Number(decision.costEstimate.toFixed(6)),
      saved: Number((decision.baselineCost - decision.costEstimate).toFixed(6)),
      reasoning: decision.reasoning.slice(0, 200),
      blocked: false,
    });
  } else {
    res.setHeader("X-ZK-Router-Model", routedModel);
    res.setHeader("X-ZK-Router-Tier", tier);
    res.setHeader("X-ZK-Router-Session", autoSessionId);
    res.setHeader("X-ZK-Router-Reasoning", reasoning.slice(0, 200));
    stats.requests++;
    stats.byModel[routedModel] = (stats.byModel[routedModel] ?? 0) + 1;
    appendAudit(adminState, {
      ts: Date.now(),
      tier,
      model: routedModel,
      cost: 0,
      saved: 0,
      reasoning: reasoning.slice(0, 200),
      blocked: false,
    });
  }

  const providerRoute = resolvedModelEntry?.route ?? "openrouter";
  const holderOnly = !!resolvedModelEntry?.holderOnly;
  const openRouterHeaders = providerRoute === "openrouter" ? buildOpenRouterRequestHeaders(req, chatReq) : {};
  if (providerRoute === "openrouter" && decision) {
    applyOpenRouterModelFallbacks(chatReq, routedModel, tier, prompt, systemPrompt, maxTokens);
  }
  await withWeaveTurn(
    {
      sessionId: autoSessionId,
      requestedModel,
      routedModel,
      tier,
      reasoning,
      stream,
      provider: providerRoute,
      route: providerRoute,
    },
    async (turn) => {
      if (holderOnly) {
        const holder = requireClawdHolder(req, res);
        if (!holder.ok) return;
      }
      if (providerRoute === "xai") {
        await forwardToXaiResponses(chatReq, routedModel, resolvedModelEntry?.upstreamModel, res, stream, getXaiTimeoutMs(activeConfig().timeoutMs), turn);
      } else if (providerRoute === "redpill") {
        await forwardToRedpill(chatReq, routedModel, res, stream, turn);
      } else if (providerRoute === "fireworks") {
        await forwardToFireworks(chatReq, routedModel, res, stream, turn);
      } else if (providerRoute === "ollama") {
        await forwardToOllama(chatReq, resolvedModelEntry?.upstreamModel ?? routedModel, res, stream, turn);
      } else {
        await forwardToOpenRouter(chatReq, routedModel, res, stream, turn, openRouterHeaders);
      }
    },
  );
}

function handleListModels(_req: IncomingMessage, res: ServerResponse): void {
  const now = Math.floor(Date.now() / 1000);
  // Per-model shape mirrors OpenAI's /v1/models with zk-router metadata
  // exposed both at the top level (for clients that don't know about
  // x_zk_router) and inside the meta bucket (for clients that do).
  const redpillEnabled = !!process.env.REDPILL_API_KEY;
  const fireworksEnabled = !!process.env.FIREWORKS_API_KEY;
  const xaiEnabled = !!getXaiApiKey();
  const ollamaEnabled = isOllamaEnabled();
  const data: Array<Record<string, unknown> & { x_clawd: Record<string, unknown> }> = getModelRegistry()
    .filter((m) => m.enabled !== false)
    .map((m) => ({
      id: m.id,
      object: "model",
      created: now,
      owned_by: m.provider,
      root: m.id,
      parent: null,
      name: m.name,
      clawd_tier: m.tier,
      modality: m.modality ?? "text",
      x_clawd: {
        tier: m.tier,
        free: !!m.free,
        accessible:
          m.route === "redpill"
            ? redpillEnabled
            : m.route === "fireworks"
              ? fireworksEnabled
              : m.route === "xai"
                ? xaiEnabled
                : m.route === "ollama"
                  ? ollamaEnabled
                  : true,
        modality: m.modality ?? "text",
        contextWindow: m.contextWindow,
        supportsTools: !!m.supportsTools,
        reasoning: !!m.reasoning,
        inputPrice: m.inputPrice,
        outputPrice: m.outputPrice,
        route: m.route ?? "openrouter",
        upstreamModel: m.upstreamModel,
        holderOnly: !!m.holderOnly,
        directApi: !!m.directApi,
        capabilities: m.capabilities ?? [],
        confidential: !!m.confidential,
        gatewayProtected: !!m.gatewayProtected,
        tee: !!m.tee,
        attestationProvider: m.attestationProvider,
        teeVerifier: m.teeVerifier,
        uncensored: !!m.uncensored,
        privateInference: !!m.privateInference,
        supportsAttestation: !!m.supportsAttestation,
        supportsRequestSignature: !!m.supportsRequestSignature,
        source: m.source ?? "registry",
        privateModel: !!m.privateModel,
        variant: m.variant,
      },
    }));
  // Synthetic `auto` model — smart routing picks the best model per request
  data.unshift({
    id: "openrouter/auto",
    object: "model",
    created: now,
    owned_by: "openrouter",
    root: "openrouter/auto",
    parent: null,
    name: "OpenRouter Auto (NotDiamond)",
    clawd_tier: "AUTO",
    modality: "text",
    x_clawd: {
      tier: "AUTO",
      free: false,
      accessible: !!openRouterApiKey,
      modality: "text",
      contextWindow: 1_000_000,
      supportsTools: true,
      reasoning: true,
      inputPrice: 0,
      outputPrice: 0,
      route: "openrouter",
      confidential: false,
      gatewayProtected: false,
      tee: false,
      uncensored: false,
      privateInference: false,
      supportsAttestation: false,
      supportsRequestSignature: false,
      source: "registry",
      autoRouter: "openrouter",
    },
  });
  data.unshift({
    id: "zkrouter/auto",
    object: "model",
    created: now,
    owned_by: "zk-router",
    root: "zkrouter/auto",
    parent: null,
    name: "zk-router auto (smart routing)",
    clawd_tier: "budget",
    modality: "text",
    x_clawd: {
      tier: "budget",
      free: false,
      accessible: true,
      modality: "text",
      contextWindow: 1_000_000,
      supportsTools: true,
      reasoning: false,
      inputPrice: 0,
      outputPrice: 0,
      route: "openrouter",
      confidential: false,
      gatewayProtected: false,
      tee: false,
      uncensored: false,
      privateInference: false,
      supportsAttestation: false,
      supportsRequestSignature: false,
      source: "registry",
      autoRouter: "clawdrouter",
    },
  });
  sendJSON(res, 200, { object: "list", data });
}

function handleHealth(_req: IncomingMessage, res: ServerResponse): void {
  const snapshot = zk ? zk.buildSnapshot() : null;
  const observability = getOpenRouterObservability();
  const registry = getModelRegistry();
  const redpillModels = registry.filter((model) => model.route === "redpill");
  const ollamaModels = registry.filter((model) => model.route === "ollama");
  sendJSON(res, 200, {
    status: observability.inputOutputLoggingExpected && !observability.loggingEligible ? "degraded" : "ok",
    service: "zk-router",
    version: "0.1.0",
    uptime: process.uptime(),
    wallet: wallet?.publicKey ?? null,
    openRouterKeyPrefix: openRouterApiKey ? `${openRouterApiKey.slice(0, 12)}…` : null,
    observability,
    weave: getWeaveTracingStatus(),
    stats: statsSummary(stats),
    birth: { enabled: !!(birthService && process.env.ZKROUTER_BIRTH_ENABLED !== "false") },
    redpill: {
      enabled: !!process.env.REDPILL_API_KEY,
      gatewayProtected: !!process.env.REDPILL_API_KEY,
      models: redpillModels.length,
      teeModels: redpillModels.filter((model) => model.tee).length,
      attestationModels: redpillModels.filter((model) => model.supportsAttestation).length,
      requestSignatureModels: redpillModels.filter((model) => model.supportsRequestSignature).length,
    },
    fireworks: {
      enabled: !!process.env.FIREWORKS_API_KEY,
      models: registry.filter((model) => model.route === "fireworks").length,
    },
    xai: {
      enabled: !!getXaiApiKey(),
      holderOnly: true,
      baseUrl: getXaiApiBase(),
      models: registry.filter((model) => model.route === "xai").length,
      capabilities: XAI_CAPABILITIES.map((capability) => capability.id),
    },
    ollama: {
      enabled: isOllamaEnabled(),
      baseUrl: getOllamaApiBase(),
      models: ollamaModels.length,
      capabilities: ["openai_compatible", "streaming", "local"],
    },
    zk: snapshot
      ? {
          enabled: zk?.isEnabled() ?? false,
          nullifierCount: snapshot.nullifiers.count,
          bucketCount: snapshot.compressedState.buckets.length,
          attestationCount: snapshot.attestations.active,
          economics: snapshot.economics,
        }
      : { enabled: false, nullifierCount: 0, bucketCount: 0, attestationCount: 0 },
  });
}

async function proxyRedpillJson(pathname: string, searchParams: URLSearchParams, res: ServerResponse): Promise<void> {
  const apiKey = process.env.REDPILL_API_KEY;
  if (!apiKey) {
    sendError(res, 503, "REDPILL_API_KEY is not configured", "no_api_key");
    return;
  }
  const upstreamUrl = `${getRedpillApiBase()}${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
  const upstream = await fetch(upstreamUrl, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  const body = await upstream.text();
  res.writeHead(upstream.status, { "Content-Type": upstream.headers.get("content-type") ?? "application/json" });
  res.end(body);
}

async function handleTeeAttestation(url: string, res: ServerResponse): Promise<void> {
  const parsed = new URL(url, "http://localhost");
  // RedPill supports gateway-level reports with a fresh nonce, and model-level
  // reports when `model` is supplied for confidential GPU backends. The live
  // API still requires a model today, so gateway aliases default to the
  // configured TEE/private model while preserving explicit model requests.
  if (!parsed.searchParams.get("model")) {
    const fallbackModel =
      process.env.REDPILL_TEE_MODEL ??
      process.env.REDPILL_MODEL ??
      process.env.REDPILL_GLM_MODEL2 ??
      process.env.REDPILL_MODEL2 ??
      process.env.REDPILL_MODEL1 ??
      process.env.REDPILLMODEL1;
    if (fallbackModel) parsed.searchParams.set("model", fallbackModel);
  }
  await proxyRedpillJson("/attestation/report", parsed.searchParams, res);
}

async function handleTeeSignature(url: string, res: ServerResponse): Promise<void> {
  const parsed = new URL(url, "http://localhost");
  const requestId = parsed.pathname.split("/v1/tee/signature/")[1] ?? "";
  if (!requestId) {
    sendError(res, 400, "request id is required", "bad_request");
    return;
  }
  const model = parsed.searchParams.get("model");
  if (!model) {
    sendError(res, 400, "model is required", "bad_request");
    return;
  }
  await proxyRedpillJson(`/signature/${encodeURIComponent(requestId)}`, parsed.searchParams, res);
}

function handleStats(_req: IncomingMessage, res: ServerResponse): void {
  sendJSON(res, 200, stats);
}

function handleConfig(_req: IncomingMessage, res: ServerResponse): void {
  sendJSON(res, 200, {
    configPath: getConfigPath(),
    config: getSanitizedConfig(),
    observability: getOpenRouterObservability(),
    weave: getWeaveTracingStatus(),
    routing: { version: DEFAULT_ROUTING_CONFIG.version, tiers: Object.keys(DEFAULT_ROUTING_CONFIG.tiers) },
  });
}

function handleReloadConfig(_req: IncomingMessage, res: ServerResponse): void {
  reloadConfig();
  sendJSON(res, 200, { status: "reloaded", configPath: getConfigPath() });
}

function handleZkRelay(_req: IncomingMessage, res: ServerResponse): void {
  if (!zk) {
    sendJSON(res, 200, { enabled: false });
    return;
  }
  sendJSON(res, 200, zk.buildSnapshot());
}

function handleZkNullifier(url: string, res: ServerResponse): void {
  if (!zk) {
    sendJSON(res, 200, { enabled: false, spent: false });
    return;
  }
  const encoded = url.split("/v1/zk/nullifier/")[1] ?? "";
  const raw = decodeURIComponent(encoded.split("?")[0] ?? "").trim();
  if (!raw) {
    sendError(res, 400, "nullifier path parameter is required", "bad_request");
    return;
  }
  try {
    const status = zk.nullifiers.status(normalizeHex32(raw));
    sendJSON(res, 200, status);
  } catch (err) {
    sendError(res, 400, (err as Error).message, "bad_request");
  }
}

async function handleZkAttest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!zk || !wallet) {
    sendError(res, 503, "ZK service unavailable", "service_unavailable");
    return;
  }
  const bodyStr = await readBody(req);
  let body: { wallet?: string; tier?: "WHALE" | "DIAMOND" | "HOLDER" | "FREE"; challenge?: string; ttlSec?: number };
  try {
    body = JSON.parse(bodyStr);
  } catch {
    sendError(res, 400, "Invalid JSON body");
    return;
  }
  if (!body.wallet || !body.tier) {
    sendError(res, 400, "wallet and tier are required", "bad_request");
    return;
  }
  const challenge = body.challenge?.trim() || `att-${Date.now().toString(36)}`;
  const minted = mintAttestation({
    wallet: body.wallet,
    tier: body.tier,
    challenge,
    ttlSec: body.ttlSec ?? 300,
    operatorSecretKey: wallet.secretKey,
  });
  const tracked = await zk.trackTierAttestation(minted.attestation);
  sendJSON(res, tracked.ok ? 200 : 409, {
    ok: tracked.ok,
    challenge,
    attestation: minted.attestation,
    proofCommitment: minted.proofCommitment,
    replayed: !tracked.ok,
    nullifier: tracked.nullifier,
  });
}

async function handleZkVerify(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!zk) {
    sendError(res, 503, "ZK service unavailable", "service_unavailable");
    return;
  }
  const bodyStr = await readBody(req);
  let body: { attestation?: Parameters<typeof verifyAttestationAsync>[0]["attestation"]; proof?: Parameters<typeof verifyAttestationAsync>[0]["proof"] };
  try {
    body = JSON.parse(bodyStr);
  } catch {
    sendError(res, 400, "Invalid JSON body");
    return;
  }
  if (!body.attestation) {
    sendError(res, 400, "attestation is required", "bad_request");
    return;
  }
  const result = await verifyAttestationAsync({
    attestation: body.attestation,
    proof: body.proof,
    spentNullifiers: zk.nullifiers,
    verifyOptions: {
      rpcUrl: zk.config.rpcUrl || undefined,
      apiKey: zk.config.apiKey || undefined,
      network: envFirst("CLAWDROUTER_NETWORK", "ZKROUTER_NETWORK") === "solana-devnet" ? "solana-devnet" : "solana-mainnet",
    },
  });
  sendJSON(res, result.ok ? 200 : 400, result);
}

function handleModeAliases(_req: IncomingMessage, res: ServerResponse): void {
  sendJSON(res, 200, { aliases: listModeAliases() });
}

function handleXaiCapabilities(req: IncomingMessage, res: ServerResponse): boolean {
  const holder = requireClawdHolder(req, res);
  if (!holder.ok) return true;
  sendJSON(res, 200, {
    enabled: !!getXaiApiKey(),
    holderOnly: true,
    baseUrl: getXaiApiBase(),
    models: getModelRegistry()
      .filter((model) => model.route === "xai")
      .map((model) => ({
        id: model.id,
        upstreamModel: model.upstreamModel ?? model.id.replace(/^x-ai\//, "").replace(/^xai\//, ""),
        modality: model.modality ?? "text",
        capabilities: model.capabilities ?? [],
      })),
    capabilities: XAI_CAPABILITIES,
  });
  return true;
}

async function handleXaiProxy(
  req: IncomingMessage,
  res: ServerResponse,
  upstreamPath: string,
  defaultModel?: string,
): Promise<boolean> {
  const holder = requireClawdHolder(req, res);
  if (!holder.ok) return true;
  const explicitSessionId = req.headers["x-session-id"];
  const sessionId = typeof explicitSessionId === "string" && explicitSessionId.trim()
    ? explicitSessionId.trim()
    : `proxy:${hashText(`${req.method ?? "GET"}:${upstreamPath}:${Date.now()}`)}`;
  await withWeaveTurn(
    {
      sessionId,
      requestedModel: defaultModel ?? "xai-proxy",
      routedModel: defaultModel ?? "xai-proxy",
      tier: "PROXY",
      reasoning: `holder-gated xAI proxy ${upstreamPath}`,
      stream: false,
      provider: "xai",
      route: upstreamPath,
    },
    async (turn) => {
      await proxyXaiJson(req, res, upstreamPath, { defaultModel, timeoutMs: getXaiTimeoutMs(activeConfig().timeoutMs), turn });
    },
  );
  return true;
}

// ── Router ──────────────────────────────────────────────────────

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = req.method ?? "GET";
  const url = req.url ?? "/";
  const parsedUrl = new URL(url, "http://localhost");
  const pathname = parsedUrl.pathname;

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-ZK-Router-Key, X-Clawd-Wallet, X-Clawd-Gate-Issued-At, X-Clawd-Gate-Expires-At, X-Clawd-Gate-Proof");

  if (method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (method === "POST" && (url === "/v1/chat/completions" || url === "/chat/completions")) {
      await handleChatCompletions(req, res);
    } else if (method === "GET" && (url === "/v1/models" || url === "/models")) {
      handleListModels(req, res);
    } else if (method === "GET" && url === "/health") {
      handleHealth(req, res);
    } else if (method === "GET" && url === "/stats") {
      handleStats(req, res);
    } else if (method === "GET" && url === "/config") {
      handleConfig(req, res);
    } else if (method === "POST" && (url === "/reload-config" || url === "/reload")) {
      handleReloadConfig(req, res);
    } else if (method === "GET" && (url === "/v1/relay/zk" || url === "/relay/zk" || url === "/v1/zk")) {
      handleZkRelay(req, res);
    } else if (method === "GET" && url.startsWith("/v1/zk/nullifier/")) {
      handleZkNullifier(url, res);
    } else if (method === "POST" && url === "/v1/zk/attest") {
      await handleZkAttest(req, res);
    } else if (method === "POST" && url === "/v1/zk/verify") {
      await handleZkVerify(req, res);
    } else if (
      method === "GET" &&
      (url.startsWith("/v1/tee/attestation/report") || url.startsWith("/v1/tee/gateway/attestation") || url.startsWith("/v1/tee/gateway/report"))
    ) {
      await handleTeeAttestation(url, res);
    } else if (method === "GET" && url.startsWith("/v1/tee/signature/")) {
      await handleTeeSignature(url, res);
    } else if (method === "GET" && url === "/v1/mode-aliases") {
      handleModeAliases(req, res);
    } else if (method === "GET" && (pathname === "/perps" || pathname.startsWith("/perps/") || pathname === "/v1/perps" || pathname.startsWith("/v1/perps/"))) {
      await handlePerpsRequest(req, res);
    } else if (method === "GET" && (pathname === "/v1/xai/capabilities" || pathname === "/xai/capabilities")) {
      handleXaiCapabilities(req, res);
    } else if (method === "POST" && (pathname === "/v1/trading/agent" || pathname === "/trading/agent")) {
      const holder = requireClawdHolder(req, res);
      if (!holder.ok) return;
      await handleNemotronTradingAgent(req, res, openRouterApiKey);
    } else if (method === "POST" && (pathname === "/v1/trading/chat" || pathname === "/trading/chat")) {
      const holder = requireClawdHolder(req, res);
      if (!holder.ok) return;
      await handleNemotronTradingChat(req, res, openRouterApiKey);
    } else if (method === "POST" && (pathname === "/v1/openrouter/agent" || pathname === "/openrouter/agent")) {
      const holder = requireClawdHolder(req, res);
      if (!holder.ok) return;
      await handleOpenRouterAgent(req, res, openRouterApiKey);
    } else if (method === "POST" && (pathname === "/v1/openrouter/review" || pathname === "/openrouter/review")) {
      const holder = requireClawdHolder(req, res);
      if (!holder.ok) return;
      await handleOpenRouterReview(req, res, openRouterApiKey);
    } else if (method === "POST" && (pathname === "/v1/openrouter/delegate" || pathname === "/openrouter/delegate")) {
      const holder = requireClawdHolder(req, res);
      if (!holder.ok) return;
      await handleOpenRouterDelegate(req, res, openRouterApiKey);
    } else if (
      (pathname === "/v1/openrouter/video/models" || pathname === "/openrouter/video/models" ||
        pathname === "/v1/openrouter/video/select" || pathname === "/openrouter/video/select" ||
        pathname === "/v1/openrouter/video/submit" || pathname === "/openrouter/video/submit" ||
        /^\/v1\/openrouter\/video\/[^/]+(?:\/content)?$/.test(pathname) ||
        /^\/openrouter\/video\/[^/]+(?:\/content)?$/.test(pathname))
    ) {
      const holder = requireClawdHolder(req, res);
      if (!holder.ok) return;
      if (await handleOpenRouterVideo(req, res, openRouterApiKey, pathname)) return;
    } else if (method === "GET" && (pathname === "/v1/openrouter/analytics/user-activity" || pathname === "/openrouter/analytics/user-activity")) {
      await handleOpenRouterAnalytics(req, res);
    } else if (method === "POST" && (pathname === "/v1/xai/responses" || pathname === "/v1/responses" || pathname === "/responses")) {
      await handleXaiProxy(req, res, "/responses", "grok-4.3");
    } else if (method === "POST" && (pathname === "/v1/xai/chat/completions" || pathname === "/xai/chat/completions")) {
      await handleXaiProxy(req, res, "/chat/completions", "grok-4.3");
    } else if (method === "POST" && (pathname === "/v1/images/generations" || pathname === "/v1/xai/images/generations")) {
      await handleXaiProxy(req, res, "/images/generations", "grok-imagine-image-quality");
    } else if (method === "POST" && (pathname === "/v1/images/edits" || pathname === "/v1/xai/images/edits")) {
      await handleXaiProxy(req, res, "/images/edits", "grok-imagine-image-quality");
    } else if (method === "POST" && (pathname === "/v1/videos/generations" || pathname === "/v1/xai/videos/generations")) {
      await handleXaiProxy(req, res, "/videos/generations", "grok-imagine-video");
    } else if (method === "POST" && (pathname === "/v1/videos/edits" || pathname === "/v1/xai/videos/edits")) {
      await handleXaiProxy(req, res, "/videos/edits", "grok-imagine-video");
    } else if (method === "POST" && (pathname === "/v1/videos/extensions" || pathname === "/v1/xai/videos/extensions")) {
      await handleXaiProxy(req, res, "/videos/extensions", "grok-imagine-video");
    } else if (method === "GET" && /^\/v1\/videos\/[^/]+$/.test(pathname)) {
      await handleXaiProxy(req, res, `/videos/${encodeURIComponent(pathname.split("/").pop() ?? "")}${parsedUrl.search}`);
    } else if (method === "GET" && /^\/v1\/xai\/videos\/[^/]+$/.test(pathname)) {
      await handleXaiProxy(req, res, `/videos/${encodeURIComponent(pathname.split("/").pop() ?? "")}${parsedUrl.search}`);
    } else if (await handleGateStatus(req, res)) {
      return;
    } else if (await handleGateConnect(req, res)) {
      return;
    } else if (await handleBirthProvision(req, res, async () => {
      if (!wallet) return { ok: false, message: "router wallet not loaded" };
      openRouterApiKey = null;
      try {
        await startBirthIfNeeded();
        const k: string | null = openRouterApiKey;
        return {
          ok: k !== null,
          message: k ? "key provisioned" : "birth produced no key",
          keyPrefix: k ? (k as string).slice(0, 12) + "…" : undefined,
        };
      } catch (err) {
        return { ok: false, message: (err as Error).message };
      }
    })) {
      return;
    } else if (await handleGateDisconnect(req, res)) {
      return;
    } else if (await handleAdminRequest(req, res, url, {
      state: adminState,
      stats,
      forceBirth: async () => {
        if (!wallet) return { ok: false, message: "wallet not loaded" };
        try {
          openRouterApiKey = null;
          await startBirthIfNeeded();
          return { ok: !!openRouterApiKey, message: openRouterApiKey ? "birth completed" : "birth produced no key" };
        } catch (err) {
          return { ok: false, message: (err as Error).message };
        }
      },
      forceRenew: async () => ({ ok: false, message: "renew not yet implemented — use force-birth" }),
      lastConfigReloadAt: () => {
        lastConfigReloadAt = Date.now();
        return lastConfigReloadAt;
      },
    })) {
      return;
    } else {
      sendError(res, 404, `Not found: ${method} ${url}`, "not_found");
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error(`unhandled: ${msg}`);
    if (!res.headersSent) sendError(res, 500, msg);
  }
}

// ── Startup ─────────────────────────────────────────────────────

async function startBirthIfNeeded(): Promise<void> {
  if (process.env.ZKROUTER_BIRTH_ENABLED === "false") return;
  if (openRouterApiKey) {
    logger.info("birth: skipped (OPENROUTER_API_KEY already set)");
    return;
  }
  // In production (Fly), auto-trigger is OFF by default — the user
  // must POST /v1/gate/connect with their $CLAWD-holding wallet,
  // then POST /v1/birth/provision. This keeps the gate enforced.
  if (process.env.ZKROUTER_BIRTH_AUTO_TRIGGER !== "true") {
    logger.info("birth: auto-trigger disabled — POST /v1/gate/connect then /v1/birth/provision");
    return;
  }
  const _autoTrigger = process.env.ZKROUTER_BIRTH_AUTO_TRIGGER;
  if (_autoTrigger !== "true") {
    logger.info(`birth: ZKROUTER_BIRTH_AUTO_TRIGGER=${_autoTrigger} (treating as "false")`);
    return;
  }
  // Auto-trigger path — still gate it on the $CLAWD holder check
  const gate = checkBirthGate();
  if (!gate.ok) {
    logger.warn(`birth: auto-trigger blocked by gate — ${gate.reason}`);
    return;
  }
  logger.info(`birth: auto-triggering for $CLAWD holder ${gate.session.wallet.slice(0, 8)}…`);
  try {
    const cfg: BirthConfig = defaultBirthConfig();
    // Override with env vars
    if (envFirst("CLAWDROUTER_VALIDATION_URL", "ZKROUTER_BIRTH_CONTROL_PLANE_URL")) {
      cfg.controlPlaneUrl = envFirst("CLAWDROUTER_VALIDATION_URL", "ZKROUTER_BIRTH_CONTROL_PLANE_URL")!;
    }
    if (envFirst("CLAWDROUTER_BIRTH_VAULT_DIR", "ZKROUTER_BIRTH_VAULT_DIR")) {
      cfg.vaultDir = envFirst("CLAWDROUTER_BIRTH_VAULT_DIR", "ZKROUTER_BIRTH_VAULT_DIR")!;
    }
    cfg.autoTrigger = envFirst("CLAWDROUTER_BIRTH_AUTO_TRIGGER", "ZKROUTER_BIRTH_AUTO_TRIGGER") === "true";

    birthService = new BirthService(cfg);
    const status = await birthService.runBirth({
      wallet: wallet!,
      envOpenRouterApiKey: "",
      authMode: "local",
    });
    if (status.state === "fresh" || status.state === "reused" || status.state === "renewed") {
      openRouterApiKey = status.receipt.openrouterApiKey;
      logger.info(`birth: provisioned key ${status.receipt.openrouterKeyPrefix}… (${status.state})`);
    } else if (status.state === "denied" || status.state === "unavailable") {
      logger.warn(`birth: ${status.state} — ${status.message}`);
    } else if (status.state === "not_needed") {
      logger.info(`birth: not_needed (${status.reason})`);
    }
  } catch (err) {
    logger.warn(`birth: ${(err as Error).message}`);
  }
}

async function startZk(): Promise<void> {
  if (envFirst("CLAWDROUTER_ZK_ENABLED", "ZKROUTER_ZK_ENABLED") === "false") return;
  try {
    const zkConfig = {
      enabled: true,
      storageDir: envFirst("CLAWDROUTER_ZK_STORAGE_DIR", "ZKROUTER_ZK_STORAGE_DIR") ?? join(homedir(), ".zk-router", "zk"),
      rpcUrl: envFirst("CLAWDROUTER_ZK_RPC_URL", "ZKROUTER_ZK_RPC_URL", "CLAWDROUTER_SOLANA_RPC_URL", "HELIUS_RPC_URL") ?? "",
      treeDepth: Number.parseInt(envFirst("CLAWDROUTER_ZK_TREE_DEPTH", "ZKROUTER_ZK_TREE_DEPTH") ?? "20", 10) as 8 | 16 | 20 | 26,
      attestationTtlSec: Number.parseInt(envFirst("CLAWDROUTER_ZK_ATTESTATION_TTL_SEC", "ZKROUTER_ZK_ATTESTATION_TTL_SEC") ?? "300", 10),
      apiKey: envFirst("CLAWDROUTER_ZK_API_KEY", "ZKROUTER_ZK_API_KEY", "HELIUS_API_KEY") ?? "",
    };
    zk = createZkService(zkConfig);
    await zk.init();
    logger.info(`zk: enabled (storage=${zkConfig.storageDir})`);
  } catch (err) {
    logger.warn(`zk: init failed: ${(err as Error).message} — continuing without ZK`);
    zk = null;
  }
}

async function main(): Promise<void> {
  const cfg = activeConfig();
  logger.info(`zk-router v0.1.0 starting`);
  logger.info(`config: port=${cfg.port} host=${cfg.host} logLevel=${cfg.logLevel}`);
  if (cfg.openRouterInputOutputLoggingExpected) {
    if (isEuOpenRouterBaseUrl(cfg.openRouterBaseUrl)) {
      logger.warn("openrouter observability: expected=true but base URL is eu.openrouter.ai; OpenRouter Input & Output Logging will not capture prompts/completions for these requests");
    } else {
      logger.info("openrouter observability: input/output logging expected; verify the workspace Observability toggle is enabled in OpenRouter");
    }
  }
  await initWeaveTracing(logger);

  // 1. Load or create the user's wallet
  wallet = await loadOrCreateWallet(envFirst("CLAWDROUTER_WALLET_PATH", "ZKROUTER_WALLET_PATH"));
  logger.info(`wallet: ${wallet.publicKey}`);

  // 2. Initialize ZK
  await startZk();

  // 3. Run birth to provision a sponsored OpenRouter key
  await startBirthIfNeeded();

  // 4. Start the HTTP server
  const port = cfg.port;
  const host = cfg.host;
  const server = createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      logger.error(`request error: ${(err as Error).message}`);
      if (!res.headersSent) sendError(res, 500, (err as Error).message);
    });
  });

    server.listen(port, host, () => {
      logger.info(`zk-router proxy listening on http://${host}:${port}`);
      logger.info(`  POST /v1/chat/completions  — route & forward`);
      logger.info(`  GET  /v1/models            — list models`);
      logger.info(`  GET  /health               — health check`);
      logger.info(`  GET  /stats                — request statistics`);
      logger.info(`  GET  /v1/relay/zk           — ZK primitives snapshot`);
      logger.info(`  GET  /v1/mode-aliases       — mode override aliases`);
      logger.info(`  /v1/openrouter/*           — Agent SDK + protected analytics (${openRouterApiKey ? "OpenRouter key set" : "OpenRouter key missing"})`);
      logger.info(`  /v1/xai/*                  — holder-gated direct xAI APIs (${getXaiApiKey() ? "XAI_API_KEY set" : "XAI_API_KEY missing"})`);
      logger.info(`  Ollama local models        — ${isOllamaEnabled() ? getOllamaApiBase() : "disabled"}`);
      logger.info(`  GET  /config               — show config (sanitized)`);
      logger.info(`  POST /reload-config         — reload config`);
      logger.info(`  /v1/admin/*                 — bearer-token admin (${cfg.adminSecret ? "secret set" : "DISABLED — set CLAWDROUTER_ADMIN_SECRET"})`);
    });

  // Graceful shutdown
  const shutdown = () => {
    logger.info("shutting down...");
    server.close(() => {
      void flushWeaveTracing().finally(() => process.exit(0));
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  logger.error(`fatal: ${(err as Error).message}`);
  process.exit(1);
});
