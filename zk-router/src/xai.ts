/**
 * zk-router — direct xAI transport and holder-gated JSON proxy helpers.
 *
 * xAI's image-edit API is JSON-only, so we intentionally use fetch instead
 * of multipart SDK helpers here.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { joinUrl } from "./util/url.js";
import {
  endWeaveLLM,
  endWeaveTool,
  recordWeaveLLMResult,
  startWeaveLLM,
  startWeaveTool,
  usageFromOpenAiShape,
  type WeaveTurn,
} from "./weave-tracing.js";

type XaiChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: string } };

type XaiChatMessage = {
  role: "system" | "developer" | "user" | "assistant" | "tool";
  content: string | XaiChatContentPart[];
};

type XaiChatRequest = {
  model: string;
  messages: XaiChatMessage[];
  stream?: boolean;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  tools?: unknown[];
  reasoning?: unknown;
  include?: unknown;
  store?: boolean;
  previous_response_id?: string;
  [k: string]: unknown;
};

export type XaiCapability = {
  id: string;
  label: string;
  route: string;
  models: string[];
  description: string;
  tools?: string[];
  holderOnly: true;
};

const DEFAULT_XAI_API_BASE = "https://api.x.ai/v1";
const DEFAULT_XAI_TIMEOUT_MS = 360_000;

export const XAI_CAPABILITIES: XaiCapability[] = [
  {
    id: "chat-completions",
    label: "Grok OpenAI-compatible chat",
    route: "/v1/xai/chat/completions",
    models: ["grok-4.3", "grok-4.20-multi-agent"],
    description: "Direct xAI Chat Completions proxy for OpenAI SDK-compatible streaming clients.",
    holderOnly: true,
  },
  {
    id: "responses",
    label: "Grok text and reasoning",
    route: "/v1/xai/responses",
    models: ["grok-4.3", "grok-4.20-multi-agent", "grok-build-0.1", "grok-code-fast-1"],
    description: "Responses API for text, reasoning, built-in tools, code execution, and multi-agent research.",
    holderOnly: true,
  },
  {
    id: "web-search",
    label: "Grok web search",
    route: "/v1/xai/responses",
    models: ["grok-4.3", "grok-4.20-multi-agent"],
    tools: ["web_search"],
    description: "Search the live web through xAI Responses using XAI_API_KEY.",
    holderOnly: true,
  },
  {
    id: "x-search",
    label: "Grok X search",
    route: "/v1/xai/responses",
    models: ["grok-4.3", "grok-4.20-multi-agent"],
    tools: ["x_search"],
    description: "Search X/Twitter through xAI Responses using XAI_API_KEY.",
    holderOnly: true,
  },
  {
    id: "deep-search",
    label: "Grok deep search",
    route: "/v1/xai/responses",
    models: ["grok-4.20-multi-agent", "grok-4.3"],
    tools: ["web_search", "x_search"],
    description: "Combine web search, X search, and higher reasoning for research workflows.",
    holderOnly: true,
  },
  {
    id: "code-execution",
    label: "Grok code execution",
    route: "/v1/xai/responses",
    models: ["grok-4.3", "grok-code-fast-1"],
    tools: ["code_execution"],
    description: "Run xAI Responses with the code execution tool for holder sessions.",
    holderOnly: true,
  },
  {
    id: "multi-agent-research",
    label: "Grok multi-agent research",
    route: "/v1/xai/responses",
    models: ["grok-4.20-multi-agent"],
    tools: ["web_search", "x_search"],
    description: "Use the multi-agent Grok model with live search tools for deeper synthesis.",
    holderOnly: true,
  },
  {
    id: "image-generation",
    label: "Grok Imagine image generation",
    route: "/v1/images/generations",
    models: ["grok-imagine-image-quality"],
    description: "Generate images with aspect ratio, resolution, n, and b64_json support.",
    holderOnly: true,
  },
  {
    id: "image-editing",
    label: "Grok Imagine image editing",
    route: "/v1/images/edits",
    models: ["grok-imagine-image-quality"],
    description: "JSON image edits from public URLs, data URIs, or file_id inputs.",
    holderOnly: true,
  },
  {
    id: "video-generation",
    label: "Grok Imagine video generation",
    route: "/v1/videos/generations",
    models: ["grok-imagine-video"],
    description: "Start async text-to-video, image-to-video, and reference-to-video jobs.",
    holderOnly: true,
  },
  {
    id: "video-editing",
    label: "Grok Imagine video edits and extensions",
    route: "/v1/videos/edits",
    models: ["grok-imagine-video"],
    description: "Edit or extend an existing video, then poll with /v1/videos/{request_id}.",
    holderOnly: true,
  },
];

function envFirst(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== "") return value;
  }
  return undefined;
}

export function getXaiApiBase(): string {
  return (envFirst("CLAWDROUTER_XAI_API_BASE", "ZKROUTER_XAI_API_BASE", "XAI_API_BASE") ?? DEFAULT_XAI_API_BASE).replace(/\/+$/, "");
}

export function getXaiApiKey(): string | null {
  return envFirst("XAI_API_KEY", "CLAWDROUTER_XAI_API_KEY", "ZKROUTER_XAI_API_KEY") ?? null;
}

export function getXaiTimeoutMs(fallbackMs = DEFAULT_XAI_TIMEOUT_MS): number {
  const raw = envFirst("CLAWDROUTER_XAI_TIMEOUT_MS", "ZKROUTER_XAI_TIMEOUT_MS", "XAI_TIMEOUT_MS");
  if (!raw) return Math.max(fallbackMs, DEFAULT_XAI_TIMEOUT_MS);
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : Math.max(fallbackMs, DEFAULT_XAI_TIMEOUT_MS);
}

export function normalizeXaiModelId(model: string, upstreamModel?: string): string {
  if (upstreamModel) return upstreamModel;
  return model.replace(/^x-ai\//, "").replace(/^xai\//, "");
}

export function isMultiAgentModel(model: string): boolean {
  return /grok-4\.20-multi-agent/i.test(model);
}

function sendError(res: ServerResponse, status: number, message: string, type = "xai_error"): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: { message, type, code: status } }));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    req.on("error", reject);
  });
}

function chatContentToText(content: XaiChatMessage["content"]): string {
  if (typeof content === "string") return content;
  return content
    .map((part) => {
      if (part.type === "text") return part.text;
      return part.image_url.url;
    })
    .filter(Boolean)
    .join("\n");
}

function messagesToResponsesInput(messages: XaiChatMessage[]): Array<{ role: string; content: string }> {
  return messages.map((message) => ({
    role: message.role === "developer" ? "system" : message.role === "tool" ? "user" : message.role,
    content: chatContentToText(message.content),
  }));
}

function buildResponsesBody(chatReq: XaiChatRequest, model: string): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    input: messagesToResponsesInput(chatReq.messages),
    store: chatReq.store ?? false,
  };

  if (chatReq.stream) body.stream = true;
  if (chatReq.temperature !== undefined) body.temperature = chatReq.temperature;
  if (chatReq.top_p !== undefined) body.top_p = chatReq.top_p;
  if (chatReq.reasoning !== undefined) body.reasoning = chatReq.reasoning;
  if (chatReq.include !== undefined) body.include = chatReq.include;
  if (chatReq.tools !== undefined) body.tools = chatReq.tools;
  if (chatReq.previous_response_id !== undefined) body.previous_response_id = chatReq.previous_response_id;

  // xAI documents max_tokens as unsupported for multi-agent responses.
  if (!isMultiAgentModel(model) && chatReq.max_tokens !== undefined) {
    body.max_output_tokens = chatReq.max_tokens;
  }

  return body;
}

function getOutputText(json: unknown): string {
  const payload = json as {
    output_text?: unknown;
    text?: unknown;
    choices?: Array<{ message?: { content?: unknown }; text?: unknown }>;
    output?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: unknown }>;
    }>;
  };

  if (typeof payload.output_text === "string") return payload.output_text;
  if (typeof payload.text === "string") return payload.text;
  const choice = payload.choices?.[0];
  if (typeof choice?.message?.content === "string") return choice.message.content;
  if (typeof choice?.text === "string") return choice.text;

  const pieces: string[] = [];
  for (const item of payload.output ?? []) {
    if (item.type && item.type !== "message") continue;
    for (const part of item.content ?? []) {
      if ((part.type === "output_text" || part.type === "text") && typeof part.text === "string") {
        pieces.push(part.text);
      }
    }
  }
  return pieces.join("");
}

function mapUsage(json: unknown): Record<string, unknown> | undefined {
  const usage = (json as { usage?: Record<string, unknown> }).usage;
  if (!usage) return undefined;
  const input = Number(usage.input_tokens ?? usage.prompt_tokens ?? 0);
  const output = Number(usage.output_tokens ?? usage.completion_tokens ?? 0);
  const total = Number(usage.total_tokens ?? input + output);
  return {
    prompt_tokens: input,
    completion_tokens: output,
    total_tokens: total,
    reasoning_tokens: usage.reasoning_tokens,
    xai: usage,
  };
}

function writeOpenAiChatCompletion(res: ServerResponse, status: number, model: string, json: unknown): void {
  const created = Math.floor(Date.now() / 1000);
  const payload = json as { id?: string; model?: string; server_side_tool_usage?: unknown };
  const text = getOutputText(json);
  res.writeHead(status, { "Content-Type": "application/json", "X-ZK-Router-Model": model });
  res.end(JSON.stringify({
    id: payload.id ?? `chatcmpl-xai-${created}`,
    object: "chat.completion",
    created,
    model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: text },
        finish_reason: "stop",
      },
    ],
    usage: mapUsage(json),
    x_xai: {
      id: payload.id,
      model: payload.model,
      server_side_tool_usage: payload.server_side_tool_usage,
    },
  }));
}

function streamDeltaFromEvent(json: unknown): string {
  const event = json as {
    type?: string;
    delta?: unknown;
    text?: unknown;
    choices?: Array<{ delta?: { content?: unknown } }>;
  };
  const chatDelta = event.choices?.[0]?.delta?.content;
  if (typeof chatDelta === "string") return chatDelta;
  if (event.type === "response.output_text.delta" && typeof event.delta === "string") return event.delta;
  if (event.type === "response.refusal.delta" && typeof event.delta === "string") return event.delta;
  if (!event.type && typeof event.delta === "string") return event.delta;
  if (event.type === "response.output_text.done" && typeof event.text === "string") return event.text;
  return "";
}

async function writeResponsesStream(upstream: Response, res: ServerResponse, model: string): Promise<string> {
  const id = `chatcmpl-xai-${Date.now().toString(36)}`;
  const created = Math.floor(Date.now() / 1000);
  const reader = upstream.body?.getReader();
  if (!reader) {
    sendError(res, 502, "xAI stream was empty", "upstream_error");
    return "";
  }

  res.writeHead(upstream.status, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "X-ZK-Router-Model": model,
  });

  const decoder = new TextDecoder();
  let buffer = "";
  let output = "";

  function writeDelta(delta: string): void {
    if (!delta) return;
    output += delta;
    res.write(`data: ${JSON.stringify({
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [{ index: 0, delta: { content: delta }, finish_reason: null }],
    })}\n\n`);
  }

  function finish(): void {
    res.write(`data: ${JSON.stringify({
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    })}\n\n`);
    res.write("data: [DONE]\n\n");
  }

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx = buffer.indexOf("\n\n");
    while (idx !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const dataLines = block
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim());
      for (const data of dataLines) {
        if (!data || data === "[DONE]") continue;
        try {
          writeDelta(streamDeltaFromEvent(JSON.parse(data)));
        } catch {
          // Ignore malformed upstream event fragments.
        }
      }
      idx = buffer.indexOf("\n\n");
    }
  }

  finish();
  res.end();
  return output;
}

export async function forwardToXaiResponses(
  chatReq: XaiChatRequest,
  routedModel: string,
  upstreamModel: string | undefined,
  res: ServerResponse,
  stream: boolean,
  timeoutMs: number,
  turn?: WeaveTurn | null,
): Promise<void> {
  const apiKey = getXaiApiKey();
  if (!apiKey) {
    sendError(res, 503, "XAI_API_KEY is not configured", "no_api_key");
    return;
  }

  const model = normalizeXaiModelId(routedModel, upstreamModel);
  const body = JSON.stringify(buildResponsesBody({ ...chatReq, stream }, model));
  const llm = startWeaveLLM(turn, { providerName: "xai", model, inputMessages: chatReq.messages });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const upstream = await fetch(joinUrl(getXaiApiBase(), "/responses"), {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body,
      signal: ctrl.signal,
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => "");
      endWeaveLLM(llm, new Error(`xAI ${upstream.status}: ${errText.slice(0, 600)}`));
      sendError(res, upstream.status, `xAI ${upstream.status}: ${errText.slice(0, 600)}`, "upstream_error");
      return;
    }

    if (stream) {
      const output = await writeResponsesStream(upstream, res, routedModel);
      recordWeaveLLMResult(llm, { output });
      endWeaveLLM(llm);
      return;
    }

    const text = await upstream.text();
    const json = JSON.parse(text) as unknown;
    recordWeaveLLMResult(llm, {
      output: getOutputText(json),
      usage: usageFromOpenAiShape((json as { usage?: unknown }).usage),
    });
    endWeaveLLM(llm);
    writeOpenAiChatCompletion(res, upstream.status, routedModel, json);
  } catch (err) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : String(err);
    endWeaveLLM(llm, err);
    sendError(res, /abort|timeout/i.test(msg) ? 504 : 502, `xAI error: ${msg}`, /abort|timeout/i.test(msg) ? "upstream_timeout" : "upstream_error");
  }
}

export async function proxyXaiJson(
  req: IncomingMessage,
  res: ServerResponse,
  upstreamPath: string,
  opts: { defaultModel?: string; timeoutMs: number; turn?: WeaveTurn | null } = { timeoutMs: 120_000 },
): Promise<void> {
  const apiKey = getXaiApiKey();
  if (!apiKey) {
    sendError(res, 503, "XAI_API_KEY is not configured", "no_api_key");
    return;
  }

  const method = req.method ?? "GET";
  let body: string | undefined;
  if (method !== "GET" && method !== "HEAD") {
    body = await readBody(req);
    if (opts.defaultModel && body) {
      try {
        const parsed = JSON.parse(body) as Record<string, unknown>;
        if (!parsed.model) parsed.model = opts.defaultModel;
        body = JSON.stringify(parsed);
      } catch {
        sendError(res, 400, "Invalid JSON body", "bad_request");
        return;
      }
    }
  }

  const tool = startWeaveTool(opts.turn, "xai.proxy", {
    method,
    upstreamPath,
    defaultModel: opts.defaultModel,
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
  try {
    const upstream = await fetch(joinUrl(getXaiApiBase(), upstreamPath), {
      method,
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body,
      signal: ctrl.signal,
    });
    clearTimeout(timer);

    const contentType = upstream.headers.get("content-type") ?? "application/json";
    if (contentType.includes("text/event-stream") && upstream.body) {
      endWeaveTool(tool, {
        status: upstream.status,
        upstreamPath,
        contentType,
        streaming: true,
      });
      res.writeHead(upstream.status, {
        "Content-Type": contentType,
        "Cache-Control": upstream.headers.get("cache-control") ?? "no-cache",
        "X-ZK-Router-Model": opts.defaultModel ?? "xai",
      });
      const reader = upstream.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) res.write(Buffer.from(value));
      }
      res.end();
      return;
    }

    const text = await upstream.text();
    endWeaveTool(tool, {
      status: upstream.status,
      upstreamPath,
      contentType,
    });
    res.writeHead(upstream.status, {
      "Content-Type": contentType,
      "X-ZK-Router-Model": opts.defaultModel ?? "xai",
    });
    res.end(text);
  } catch (err) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : String(err);
    endWeaveTool(tool, undefined, err);
    sendError(res, /abort|timeout/i.test(msg) ? 504 : 502, `xAI error: ${msg}`, /abort|timeout/i.test(msg) ? "upstream_timeout" : "upstream_error");
  }
}
