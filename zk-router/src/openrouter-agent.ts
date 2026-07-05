/**
 * OpenRouter Agent SDK integration.
 *
 * Exposes a bounded tool-using agent loop plus the TypeScript SDK analytics
 * method without leaking server-side OpenRouter keys to the browser.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  OpenRouter as OpenRouterAgent,
  maxCost,
  maxTokensUsed,
  stepCountIs,
  tool,
  type ConversationState,
  type StateAccessor,
  type Tool,
} from "@openrouter/agent";
import { OpenRouter as OpenRouterSdk } from "@openrouter/sdk";
import { z } from "zod";

import { checkAdminAuth, readJsonBody } from "./admin.js";
import { getConfig } from "./config.js";
import { getModelRegistry, resolveAlias } from "./models.js";

type AgentMessage = {
  role?: unknown;
  content?: unknown;
};

type AgentBody = {
  input?: unknown;
  messages?: unknown;
  model?: unknown;
  mode?: unknown;
  runId?: unknown;
  sessionId?: unknown;
  resume?: unknown;
  iterations?: unknown;
  maxSteps?: unknown;
  maxCostUsd?: unknown;
  maxTokensUsed?: unknown;
  temperature?: unknown;
};

const REVIEW_PROMPT = `Review your last response adversarially.
- Are there gaps, ambiguities, or unverified claims?
- If the work is complete and every claim is verified, reply with only [DONE].
- Otherwise list the gaps and continue improving the result.`;

const ADVISOR_WORTHY_SIGNALS = new Set([
  "billing-path",
  "large-diff",
  "missing-rollback",
  "missing-tests",
  "schema-change",
  "unknown-owner",
  "high-cost",
  "irreversible",
]);

const PRIORITY_PROFILES: Record<string, { speed: number; cost: number; quality: number }> = {
  fast: { speed: 0.55, cost: 0.35, quality: 0.1 },
  fastAndCheap: { speed: 0.55, cost: 0.35, quality: 0.1 },
  quality: { speed: 0.15, cost: 0.3, quality: 0.55 },
  qualityAndCost: { speed: 0.15, cost: 0.3, quality: 0.55 },
  balanced: { speed: 0.33, cost: 0.33, quality: 0.34 },
};

function envFirst(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== "") return value;
  }
  return undefined;
}

function envInt(defaultValue: number, ...keys: string[]): number {
  const value = envFirst(...keys);
  if (!value) return defaultValue;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function envNumber(defaultValue: number, ...keys: string[]): number {
  const value = envFirst(...keys);
  if (!value) return defaultValue;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number.parseInt(value, 10) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(parsed)));
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number.parseFloat(value) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function sanitizeError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]");
}

function openRouterOptions(apiKey: string) {
  const cfg = getConfig();
  return {
    apiKey,
    serverURL: cfg.openRouterBaseUrl,
    timeoutMs: envInt(cfg.timeoutMs, "OPENROUTER_AGENT_TIMEOUT_MS", "CLAWDROUTER_TIMEOUT_MS", "ZKROUTER_TIMEOUT_MS"),
    httpReferer:
      envFirst("CLAWDROUTER_OPENROUTER_SITE_URL", "OPENROUTER_SITE_URL", "NEXT_PUBLIC_SITE_URL") ??
      "https://cheshireterminal.ai/terminal",
    appTitle:
      envFirst("CLAWDROUTER_OPENROUTER_SITE_TITLE", "OPENROUTER_SITE_TITLE") ??
      "Cheshire Terminal",
    appCategories:
      envFirst("CLAWDROUTER_OPENROUTER_CATEGORIES", "OPENROUTER_APP_CATEGORIES") ??
      "cli-agent,cloud-agent",
  };
}

function openRouterHeaders(apiKey: string): Record<string, string> {
  const opts = openRouterOptions(apiKey);
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": opts.httpReferer,
    "X-Title": opts.appTitle,
    "X-OpenRouter-App-Categories": opts.appCategories,
  };
}

function openRouterBaseUrl(): string {
  return getConfig().openRouterBaseUrl.replace(/\/$/, "");
}

async function openRouterJson(apiKey: string, path: string, init: RequestInit = {}): Promise<unknown> {
  const response = await fetch(`${openRouterBaseUrl()}${path}`, {
    ...init,
    headers: {
      ...openRouterHeaders(apiKey),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const text = await response.text();
  let payload: unknown = text;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = text;
    }
  }
  if (!response.ok) {
    throw new Error(typeof payload === "string" ? payload : JSON.stringify(payload));
  }
  return payload;
}

function getStateDir(): string {
  return envFirst("OPENROUTER_AGENT_STATE_DIR", "CLAWDROUTER_AGENT_STATE_DIR") ??
    join(tmpdir(), "zk-router-openrouter-agent");
}

function safeRunId(value: unknown): string {
  const raw = typeof value === "string" && value.trim() ? value.trim() : randomUUID();
  return raw.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 96) || randomUUID();
}

function statePath(runId: string): string {
  return join(getStateDir(), `${runId}.json`);
}

function fileStateAccessor<TTools extends readonly Tool[]>(runId: string): StateAccessor<TTools> {
  const path = statePath(runId);
  return {
    load: async () => {
      const raw = await readFile(path, "utf8").catch((err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") return null;
        throw err;
      });
      return raw ? (JSON.parse(raw) as ConversationState<TTools>) : null;
    },
    save: async (state) => {
      await mkdir(getStateDir(), { recursive: true });
      const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tmp, JSON.stringify(state));
      await rename(tmp, path);
    },
  };
}

function compactModel(model: ReturnType<typeof getModelRegistry>[number]) {
  return {
    id: model.id,
    name: model.name,
    provider: model.provider,
    tier: model.tier,
    modality: model.modality ?? "text",
    contextWindow: model.contextWindow,
    supportsTools: !!model.supportsTools,
    reasoning: !!model.reasoning,
    free: !!model.free,
    route: model.route ?? "openrouter",
    capabilities: model.capabilities ?? [],
    aliases: model.aliases ?? [],
    inputPrice: model.inputPrice,
    outputPrice: model.outputPrice,
  };
}

const lookupModelsTool = tool({
  name: "lookup_models",
  description: "Search the local zk-router model registry by model id, alias, provider, modality, capability, or tier.",
  inputSchema: z.object({
    query: z.string().optional().describe("Search text, model id, alias, provider, modality, capability, or tier."),
    limit: z.number().int().min(1).max(20).optional().describe("Maximum models to return."),
  }),
  execute: async ({ query = "", limit = 8 }) => {
    const needle = query.trim().toLowerCase();
    const registry = getModelRegistry().filter((model) => model.enabled !== false);
    const resolved = needle ? resolveAlias(needle) : null;
    const matches = registry
      .filter((model) => {
        if (!needle) return true;
        const fields = [
          model.id,
          model.name,
          model.provider,
          model.tier,
          model.modality ?? "text",
          model.route ?? "openrouter",
          ...(model.aliases ?? []),
          ...(model.capabilities ?? []),
        ].map((field) => field.toLowerCase());
        return model.id === resolved || fields.some((field) => field.includes(needle));
      })
      .slice(0, limit)
      .map(compactModel);
    return {
      query,
      count: matches.length,
      models: matches,
    };
  },
});

const routerProfileTool = tool({
  name: "router_profile",
  description: "Return sanitized zk-router OpenRouter configuration and registry counts.",
  inputSchema: z.object({}),
  execute: async () => {
    const cfg = getConfig();
    const models = getModelRegistry().filter((model) => model.enabled !== false);
    const byRoute = models.reduce<Record<string, number>>((acc, model) => {
      const route = model.route ?? "openrouter";
      acc[route] = (acc[route] ?? 0) + 1;
      return acc;
    }, {});
    return {
      openRouterBaseUrl: cfg.openRouterBaseUrl,
      inputOutputLoggingExpected: cfg.openRouterInputOutputLoggingExpected,
      timeoutMs: cfg.timeoutMs,
      modelCount: models.length,
      byRoute,
      agentDefaults: {
        model: envFirst("OPENROUTER_AGENT_MODEL") ?? "anthropic/claude-sonnet-4.5",
        maxSteps: envInt(4, "OPENROUTER_AGENT_MAX_STEPS"),
        maxCostUsd: envNumber(0.25, "OPENROUTER_AGENT_MAX_COST_USD"),
      },
    };
  },
});

const humanReviewTool = tool({
  name: "human_review",
  description:
    "Request human review before a high-stakes decision. Auto-resolves low-risk checks and pauses for large, irreversible, or high-cost actions.",
  inputSchema: z.object({
    summary: z.string().describe("Short description of the decision needing review."),
    riskLevel: z.enum(["low", "medium", "high"]).default("medium"),
    costUsd: z.number().nonnegative().optional(),
    irreversible: z.boolean().default(false),
  }),
  outputSchema: z.object({
    approved: z.boolean(),
    note: z.string().optional(),
    reviewedAt: z.number().optional(),
  }),
  onToolCalled: async (input) => {
    if (input.riskLevel === "low" && !input.irreversible && (input.costUsd ?? 0) < 25) {
      return { approved: true, note: "Auto-approved by low-risk policy." };
    }
    return null;
  },
  onResponseReceived: async (raw) => {
    const parsed = z.object({
      approved: z.boolean(),
      note: z.string().optional(),
    }).parse(typeof raw === "string" ? JSON.parse(raw) : raw);
    return { ...parsed, reviewedAt: Date.now() };
  },
});

const OPENROUTER_AGENT_TOOLS = [lookupModelsTool, routerProfileTool] as const;
const OPENROUTER_HITL_TOOLS = [lookupModelsTool, routerProfileTool, humanReviewTool] as const;

function stringifyContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (!part || typeof part !== "object") return "";
      const p = part as { text?: unknown; content?: unknown };
      if (typeof p.text === "string") return p.text;
      if (typeof p.content === "string") return p.content;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

function normalizeAgentInput(body: AgentBody): string {
  if (typeof body.input === "string") return body.input.trim();
  if (Array.isArray(body.messages)) {
    return body.messages
      .map((message) => {
        const m = message as AgentMessage;
        const role = typeof m.role === "string" ? m.role : "user";
        const content = stringifyContent(m.content).trim();
        return content ? `${role.toUpperCase()}: ${content}` : "";
      })
      .filter(Boolean)
      .join("\n\n")
      .trim();
  }
  return "";
}

function compactToolCall(call: unknown) {
  const c = call as {
    name?: unknown;
    toolName?: unknown;
    arguments?: unknown;
    input?: unknown;
    id?: unknown;
    callId?: unknown;
  };
  return {
    id: typeof c.id === "string" ? c.id : typeof c.callId === "string" ? c.callId : undefined,
    name: typeof c.name === "string" ? c.name : typeof c.toolName === "string" ? c.toolName : undefined,
    input: c.input ?? c.arguments,
  };
}

function extractTextFromChatResponse(data: unknown): string {
  const payload = data as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (!part || typeof part !== "object") return "";
      const p = part as { text?: unknown; content?: unknown };
      if (typeof p.text === "string") return p.text;
      if (typeof p.content === "string") return p.content;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

function usageFromChatResponse(data: unknown): unknown {
  return (data as { usage?: unknown }).usage;
}

function finishReasonFromChatResponse(data: unknown): unknown {
  return (data as { choices?: Array<{ finish_reason?: unknown }> }).choices?.[0]?.finish_reason;
}

function arrayOfStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item)).filter(Boolean).slice(0, 20);
}

function buildAdvisorTool(advisorModel: string) {
  return {
    type: "openrouter:advisor",
    parameters: {
      name: "plan-reviewer",
      model: advisorModel,
      instructions:
        "You are a senior engineering reviewer. Review only the compact task packet. Identify hidden assumptions, missing rollback steps, missing tests, and cheaper alternatives. Be concise.",
      forward_transcript: false,
      max_completion_tokens: 220,
      temperature: 0,
    },
  };
}

function buildSubagentTool(workerModel: string, web: boolean) {
  return {
    type: "openrouter:subagent",
    parameters: {
      model: workerModel,
      instructions:
        "Complete delegated subtasks exactly as described. Be concise, structured, and return only the useful worker result.",
      max_completion_tokens: 1024,
      temperature: 0.2,
      reasoning: { effort: "low" },
      ...(web ? { tools: [{ type: "openrouter:web_search" }, { type: "openrouter:web_fetch" }] } : {}),
    },
  };
}

function formatReviewPacket(body: Record<string, unknown>): {
  packet: string;
  signals: string[];
  title: string;
  userQuestion: string;
} {
  const title = String(body.title ?? "Implementation review");
  const userQuestion = String(body.userQuestion ?? body.question ?? "Should we proceed?");
  const changedFiles = arrayOfStrings(body.changedFiles);
  const signals = arrayOfStrings(body.uncertaintySignals);
  const diffSummary = String(body.diffSummary ?? body.summary ?? body.prompt ?? "");
  return {
    title,
    userQuestion,
    signals,
    packet: [
      `Title: ${title}`,
      `Question: ${userQuestion}`,
      changedFiles.length ? `Changed files: ${changedFiles.join(", ")}` : undefined,
      signals.length ? `Uncertainty signals: ${signals.join(", ")}` : undefined,
      diffSummary ? `Summary: ${diffSummary}` : undefined,
    ].filter(Boolean).join("\n"),
  };
}

export async function handleOpenRouterAgent(
  req: IncomingMessage,
  res: ServerResponse,
  apiKey: string | null | undefined,
): Promise<boolean> {
  const key = apiKey || envFirst("OPENROUTER_API_KEY");
  if (!key) {
    writeJson(res, 503, {
      error: {
        message: "OpenRouter Agent SDK endpoint disabled - set OPENROUTER_API_KEY or provision a router key",
        type: "openrouter_not_configured",
        code: 503,
      },
    });
    return true;
  }

  let body: AgentBody;
  try {
    body = (await readJsonBody(req)) as AgentBody;
  } catch {
    writeJson(res, 400, { error: { message: "invalid JSON body", type: "invalid_request", code: 400 } });
    return true;
  }

  const input = normalizeAgentInput(body);
  const resume = body.resume && typeof body.resume === "object" ? body.resume as { callId?: unknown; output?: unknown } : null;
  if (!input && !resume) {
    writeJson(res, 400, {
      error: {
        message: "provide an `input` string, a non-empty `messages` array, or `resume` with a HITL call id",
        type: "invalid_request",
        code: 400,
      },
    });
    return true;
  }

  const mode = typeof body.mode === "string" ? body.mode : "default";
  const runId = safeRunId(body.runId ?? body.sessionId);
  const defaultMaxSteps = clampInt(envFirst("OPENROUTER_AGENT_MAX_STEPS"), 4, 1, 24);
  const defaultMaxCostUsd = clampNumber(envFirst("OPENROUTER_AGENT_MAX_COST_USD"), 0.25, 0.01, 5);
  const model =
    typeof body.model === "string" && body.model.trim()
      ? body.model.trim()
      : envFirst("OPENROUTER_AGENT_MODEL") ?? "anthropic/claude-sonnet-4.5";
  const maxSteps = clampInt(body.maxSteps, mode === "long" ? Math.max(defaultMaxSteps, 12) : defaultMaxSteps, 1, 200);
  const maxCostUsd = clampNumber(body.maxCostUsd, defaultMaxCostUsd, 0.01, 5);
  const maxTokenCeiling = clampInt(body.maxTokensUsed, envInt(50_000, "OPENROUTER_AGENT_MAX_TOKENS_USED"), 1_000, 1_000_000);
  const iterations = clampInt(body.iterations, mode === "long" ? 3 : 1, 1, 10);
  const temperature = clampNumber(body.temperature, Number.NaN, 0, 2);
  const tools = mode === "hitl" || resume ? OPENROUTER_HITL_TOOLS : OPENROUTER_AGENT_TOOLS;
  const state = fileStateAccessor<typeof tools>(runId);
  const client = new OpenRouterAgent(openRouterOptions(key));
  try {
    const runOnce = async (turnInput: string | Array<Record<string, unknown>>) => {
      const result = client.callModel({
        model,
        input: turnInput as never,
        tools,
        state,
        stopWhen: [stepCountIs(maxSteps), maxCost(maxCostUsd), maxTokensUsed(maxTokenCeiling)],
        allowFinalResponse: "Summarize the useful result for the user. Mention any tool data you relied on.",
        ...(Number.isFinite(temperature) ? { temperature } : {}),
      });
      const [text, response, toolCalls, stateSnapshot, pendingToolCalls] = await Promise.all([
        result.getText(),
        result.getResponse().catch(() => null),
        result.getToolCalls().catch(() => []),
        result.getState().catch(() => null),
        result.getPendingToolCalls().catch(() => []),
      ]);
      return { text, response, toolCalls, stateSnapshot, pendingToolCalls };
    };

    let finalText = "";
    let response: unknown = null;
    let toolCalls: unknown[] = [];
    let stateSnapshot: unknown = null;
    let pendingToolCalls: unknown[] = [];
    const loopTexts: string[] = [];

    if (resume) {
      const callId = typeof resume.callId === "string" ? resume.callId : "";
      if (!callId) {
        writeJson(res, 400, { error: { message: "resume.callId is required", type: "invalid_request", code: 400 } });
        return true;
      }
      const output = JSON.stringify(resume.output ?? { approved: false, note: "No human decision supplied." });
      const resumed = await runOnce([
        { type: "function_call_output", callId, output, status: "completed" },
      ]);
      finalText = resumed.text;
      response = resumed.response;
      toolCalls = resumed.toolCalls;
      stateSnapshot = resumed.stateSnapshot;
      pendingToolCalls = resumed.pendingToolCalls;
    } else if (mode === "long") {
      let turnInput = input;
      for (let i = 0; i < iterations; i += 1) {
        const turn = await runOnce(turnInput);
        finalText = turn.text;
        response = turn.response;
        toolCalls = turn.toolCalls;
        stateSnapshot = turn.stateSnapshot;
        pendingToolCalls = turn.pendingToolCalls;
        loopTexts.push(finalText);
        if (finalText.includes("[DONE]") || pendingToolCalls.length > 0) break;
        turnInput = REVIEW_PROMPT;
      }
    } else {
      const turn = await runOnce(
        mode === "hitl"
          ? `${input}\n\nBefore any high-risk, costly, irreversible, or user-impacting decision, call human_review with a compact summary.`
          : input,
      );
      finalText = turn.text;
      response = turn.response;
      toolCalls = turn.toolCalls;
      stateSnapshot = turn.stateSnapshot;
      pendingToolCalls = turn.pendingToolCalls;
    }

    writeJson(res, 200, {
      ok: true,
      source: "openrouter-agent-sdk",
      mode,
      runId,
      model,
      text: finalText,
      loopTexts: mode === "long" ? loopTexts : undefined,
      status: (stateSnapshot as { status?: unknown } | null)?.status,
      pendingToolCalls: pendingToolCalls.map(compactToolCall),
      toolCalls: toolCalls.map(compactToolCall),
      stop: { maxSteps, maxCostUsd, maxTokensUsed: maxTokenCeiling, iterations },
      usage: response ? (response as { usage?: unknown }).usage : undefined,
    });
  } catch (err) {
    writeJson(res, 502, {
      error: {
        message: sanitizeError(err),
        type: "openrouter_agent_error",
        code: 502,
      },
    });
  }
  return true;
}

export async function handleOpenRouterReview(
  req: IncomingMessage,
  res: ServerResponse,
  apiKey: string | null | undefined,
): Promise<boolean> {
  const key = apiKey || envFirst("OPENROUTER_API_KEY");
  if (!key) {
    writeJson(res, 503, { error: { message: "set OPENROUTER_API_KEY", type: "openrouter_not_configured", code: 503 } });
    return true;
  }
  let body: Record<string, unknown>;
  try {
    body = (await readJsonBody(req)) as Record<string, unknown>;
  } catch {
    writeJson(res, 400, { error: { message: "invalid JSON body", type: "invalid_request", code: 400 } });
    return true;
  }
  const { packet, signals, title, userQuestion } = formatReviewPacket(body);
  const executorModel = String(body.executorModel ?? envFirst("OPENROUTER_REVIEW_EXECUTOR_MODEL") ?? "openai/gpt-4o-mini");
  const advisorModel = String(body.advisorModel ?? envFirst("OPENROUTER_REVIEW_ADVISOR_MODEL") ?? "~anthropic/claude-opus-latest");
  const forceAdvisor = body.forceAdvisor === true;
  const didEnableAdvisor = forceAdvisor || signals.some((signal) => ADVISOR_WORTHY_SIGNALS.has(signal));
  const requestBody = {
    model: executorModel,
    messages: [
      {
        role: "system",
        content:
          "You are a token-efficient implementation-plan reviewer. Use the executor model for routine reasoning. If the plan-reviewer tool is available, call it at most once when a compact second-model check can change the answer. Send the advisor a compact prompt only. Do not paste full diffs, logs, secrets, or chat transcripts into the advisor prompt.",
      },
      { role: "user", content: packet || `${title}\n${userQuestion}` },
    ],
    ...(didEnableAdvisor ? { tools: [buildAdvisorTool(advisorModel)], tool_choice: "auto" } : {}),
    max_tokens: clampInt(body.maxTokens, 600, 128, 4000),
    temperature: clampNumber(body.temperature, 0.2, 0, 2),
  };
  if (body.preview === true) {
    writeJson(res, 200, { ok: true, source: "openrouter-advisor-preview", requestBody, telemetry: { executorModel, advisorModel: didEnableAdvisor ? advisorModel : null, didEnableAdvisor, signals } });
    return true;
  }
  try {
    const data = await openRouterJson(key, "/chat/completions", { method: "POST", body: JSON.stringify(requestBody) });
    writeJson(res, 200, {
      ok: true,
      source: "openrouter-advisor",
      text: extractTextFromChatResponse(data),
      raw: data,
      telemetry: {
        executorModel,
        advisorModel: didEnableAdvisor ? advisorModel : null,
        didEnableAdvisor,
        finishReason: finishReasonFromChatResponse(data),
        usage: usageFromChatResponse(data),
      },
    });
  } catch (err) {
    writeJson(res, 502, { error: { message: sanitizeError(err), type: "openrouter_review_error", code: 502 } });
  }
  return true;
}

export async function handleOpenRouterDelegate(
  req: IncomingMessage,
  res: ServerResponse,
  apiKey: string | null | undefined,
): Promise<boolean> {
  const key = apiKey || envFirst("OPENROUTER_API_KEY");
  if (!key) {
    writeJson(res, 503, { error: { message: "set OPENROUTER_API_KEY", type: "openrouter_not_configured", code: 503 } });
    return true;
  }
  let body: Record<string, unknown>;
  try {
    body = (await readJsonBody(req)) as Record<string, unknown>;
  } catch {
    writeJson(res, 400, { error: { message: "invalid JSON body", type: "invalid_request", code: 400 } });
    return true;
  }
  const task = String(body.task ?? body.prompt ?? "");
  if (!task.trim()) {
    writeJson(res, 400, { error: { message: "task or prompt is required", type: "invalid_request", code: 400 } });
    return true;
  }
  const orchestratorModel = String(body.orchestratorModel ?? envFirst("OPENROUTER_DELEGATE_ORCHESTRATOR_MODEL") ?? "~anthropic/claude-sonnet-latest");
  const workerModel = String(body.workerModel ?? envFirst("OPENROUTER_DELEGATE_WORKER_MODEL") ?? "~anthropic/claude-haiku-latest");
  const didEnableDelegation = body.enableDelegation !== false;
  const requestBody = {
    model: orchestratorModel,
    messages: [
      {
        role: "system",
        content:
          "You are a senior orchestrator. Break complex tasks into focused subtasks. Delegate routine work such as summarization, extraction, reformatting, and drafting to the subagent. Include all context the worker needs in task_description because it cannot see this conversation. Keep planning and final integration for yourself.",
      },
      { role: "user", content: task },
    ],
    ...(didEnableDelegation ? { tools: [buildSubagentTool(workerModel, body.web === true)], tool_choice: "auto" } : {}),
    max_tokens: clampInt(body.maxTokens, 900, 128, 6000),
    temperature: clampNumber(body.temperature, 0.3, 0, 2),
  };
  if (body.preview === true) {
    writeJson(res, 200, { ok: true, source: "openrouter-subagent-preview", requestBody, telemetry: { orchestratorModel, workerModel, didEnableDelegation } });
    return true;
  }
  try {
    const data = await openRouterJson(key, "/chat/completions", { method: "POST", body: JSON.stringify(requestBody) });
    writeJson(res, 200, {
      ok: true,
      source: "openrouter-subagent",
      text: extractTextFromChatResponse(data),
      raw: data,
      telemetry: {
        orchestratorModel,
        workerModel,
        didEnableDelegation,
        finishReason: finishReasonFromChatResponse(data),
        usage: usageFromChatResponse(data),
      },
    });
  } catch (err) {
    writeJson(res, 502, { error: { message: sanitizeError(err), type: "openrouter_delegate_error", code: 502 } });
  }
  return true;
}

type VideoModelLike = {
  id?: string;
  supported_resolutions?: string[];
  supportedResolutions?: string[];
  supported_aspect_ratios?: string[];
  supportedAspectRatios?: string[];
  supported_durations?: number[];
  supportedDurations?: number[];
  supported_frame_images?: string[];
  supportedFrameImages?: string[];
  generate_audio?: boolean;
  generateAudio?: boolean;
  pricing_skus?: Record<string, unknown>;
  pricingSkus?: Record<string, unknown>;
};

function videoModelsFromPayload(payload: unknown): VideoModelLike[] {
  const data = (payload as { data?: unknown }).data;
  return Array.isArray(data) ? data as VideoModelLike[] : [];
}

function listStrings(...values: unknown[]): string[] {
  for (const value of values) {
    if (Array.isArray(value)) return value.map((item) => String(item));
  }
  return [];
}

function listNumbers(...values: unknown[]): number[] {
  for (const value of values) {
    if (Array.isArray(value)) {
      return value.map((item) => Number(item)).filter((item) => Number.isFinite(item));
    }
  }
  return [];
}

function lowestAdvertisedPrice(model: VideoModelLike): number {
  const skus = model.pricing_skus ?? model.pricingSkus ?? {};
  const prices = Object.values(skus)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));
  return prices.length ? Math.min(...prices) : Number.POSITIVE_INFINITY;
}

function resolutionRankValue(resolution: string): number {
  if (/4k/i.test(resolution)) return 4;
  if (/1080/i.test(resolution)) return 3;
  if (/720/i.test(resolution)) return 2;
  if (/480/i.test(resolution)) return 1;
  return 0;
}

function modelResolutionRank(model: VideoModelLike): number {
  return Math.max(0, ...listStrings(model.supported_resolutions, model.supportedResolutions).map(resolutionRankValue));
}

function speedScore(model: VideoModelLike): number {
  const id = String(model.id ?? "").toLowerCase();
  if (id.includes("fast")) return 1;
  if (id.includes("lite") || id.includes("std")) return 0.8;
  if (id.includes("pro") || id.includes("o1")) return 0.35;
  return 0.55;
}

function normalizeScore(value: number, min: number, max: number, invert = false): number {
  if (!Number.isFinite(value) || max === min) return 0.5;
  const score = (value - min) / (max - min);
  return invert ? 1 - score : score;
}

function selectVideoModels(models: VideoModelLike[], body: Record<string, unknown>) {
  const duration = Number(body.duration ?? 4);
  const resolution = String(body.resolution ?? "720p");
  const aspectRatio = String(body.aspectRatio ?? body.aspect_ratio ?? "16:9");
  const frameType = typeof body.frameType === "string" ? body.frameType : undefined;
  const generateAudio = body.generateAudio ?? body.generate_audio;
  const priority = String(body.priority ?? "balanced");
  const weights = PRIORITY_PROFILES[priority] ?? PRIORITY_PROFILES.balanced;

  const matches = models.filter((model) => {
    const resolutions = listStrings(model.supported_resolutions, model.supportedResolutions);
    const aspectRatios = listStrings(model.supported_aspect_ratios, model.supportedAspectRatios);
    const durations = listNumbers(model.supported_durations, model.supportedDurations);
    const frameImages = listStrings(model.supported_frame_images, model.supportedFrameImages);
    const audio = model.generate_audio ?? model.generateAudio;
    return (
      (!resolution || resolutions.length === 0 || resolutions.includes(resolution)) &&
      (!aspectRatio || aspectRatios.length === 0 || aspectRatios.includes(aspectRatio)) &&
      (!Number.isFinite(duration) || durations.length === 0 || durations.includes(duration)) &&
      (!frameType || frameImages.includes(frameType)) &&
      (typeof generateAudio !== "boolean" || audio === generateAudio || generateAudio === false)
    );
  });
  const prices = matches.map(lowestAdvertisedPrice).filter(Number.isFinite);
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 0;
  const maxResolutionRank = Math.max(0, ...matches.map(modelResolutionRank));
  const ranked = matches
    .map((model) => {
      const price = lowestAdvertisedPrice(model);
      const costScore = Number.isFinite(price) ? normalizeScore(price, minPrice, maxPrice, true) : 0;
      const qualityScore = maxResolutionRank === 0 ? 0.5 : modelResolutionRank(model) / maxResolutionRank;
      const speed = speedScore(model);
      const score = weights.speed * speed + weights.cost * costScore + weights.quality * qualityScore;
      return {
        id: model.id,
        score: Number(score.toFixed(3)),
        lowestAdvertisedPrice: Number.isFinite(price) ? price : null,
        speedScore: Number(speed.toFixed(3)),
        costScore: Number(costScore.toFixed(3)),
        qualityScore: Number(qualityScore.toFixed(3)),
        supportedResolutions: listStrings(model.supported_resolutions, model.supportedResolutions),
        supportedAspectRatios: listStrings(model.supported_aspect_ratios, model.supportedAspectRatios),
        supportedDurations: listNumbers(model.supported_durations, model.supportedDurations),
      };
    })
    .sort((a, b) => b.score - a.score);
  const selected = ranked[0];
  const requestBody = selected
    ? {
        model: selected.id,
        prompt: String(body.prompt ?? ""),
        duration,
        resolution,
        aspect_ratio: aspectRatio,
        generate_audio: generateAudio === true,
        ...(body.frameImageUrl
          ? {
              frame_images: [
                {
                  type: "image_url",
                  image_url: { url: String(body.frameImageUrl) },
                  frame_type: frameType ?? "first_frame",
                },
              ],
            }
          : {}),
      }
    : null;
  return { selected, ranked: ranked.slice(0, 8), requestBody, requirements: { duration, resolution, aspectRatio, frameType, generateAudio, priority } };
}

export async function handleOpenRouterVideo(
  req: IncomingMessage,
  res: ServerResponse,
  apiKey: string | null | undefined,
  pathname: string,
): Promise<boolean> {
  const key = apiKey || envFirst("OPENROUTER_API_KEY");
  if (!key) {
    writeJson(res, 503, { error: { message: "set OPENROUTER_API_KEY", type: "openrouter_not_configured", code: 503 } });
    return true;
  }

  if (req.method === "GET" && (pathname === "/v1/openrouter/video/models" || pathname === "/openrouter/video/models")) {
    try {
      const data = await openRouterJson(key, "/videos/models", { method: "GET" });
      writeJson(res, 200, { ok: true, source: "openrouter-video-models", ...(data as Record<string, unknown>) });
    } catch (err) {
      writeJson(res, 502, { error: { message: sanitizeError(err), type: "openrouter_video_models_error", code: 502 } });
    }
    return true;
  }

  if (req.method === "POST" && (pathname === "/v1/openrouter/video/select" || pathname === "/openrouter/video/select")) {
    let body: Record<string, unknown>;
    try {
      body = (await readJsonBody(req)) as Record<string, unknown>;
    } catch {
      writeJson(res, 400, { error: { message: "invalid JSON body", type: "invalid_request", code: 400 } });
      return true;
    }
    try {
      const modelsPayload = await openRouterJson(key, "/videos/models", { method: "GET" });
      const selection = selectVideoModels(videoModelsFromPayload(modelsPayload), body);
      writeJson(res, selection.selected ? 200 : 404, { ok: !!selection.selected, source: "openrouter-video-selector", ...selection });
    } catch (err) {
      writeJson(res, 502, { error: { message: sanitizeError(err), type: "openrouter_video_select_error", code: 502 } });
    }
    return true;
  }

  if (req.method === "POST" && (pathname === "/v1/openrouter/video/submit" || pathname === "/openrouter/video/submit")) {
    let body: Record<string, unknown>;
    try {
      body = (await readJsonBody(req)) as Record<string, unknown>;
    } catch {
      writeJson(res, 400, { error: { message: "invalid JSON body", type: "invalid_request", code: 400 } });
      return true;
    }
    if (body.confirm !== true) {
      writeJson(res, 400, { error: { message: "video submission spends credits; pass confirm:true after previewing the request", type: "confirmation_required", code: 400 } });
      return true;
    }
    const requestBody = body.requestBody && typeof body.requestBody === "object"
      ? body.requestBody
      : {
          model: body.model,
          prompt: body.prompt,
          duration: body.duration,
          resolution: body.resolution,
          aspect_ratio: body.aspectRatio ?? body.aspect_ratio,
          generate_audio: body.generateAudio ?? body.generate_audio,
        };
    try {
      const job = await openRouterJson(key, "/videos", { method: "POST", body: JSON.stringify(requestBody) });
      writeJson(res, 200, { ok: true, source: "openrouter-video-submit", job });
    } catch (err) {
      writeJson(res, 502, { error: { message: sanitizeError(err), type: "openrouter_video_submit_error", code: 502 } });
    }
    return true;
  }

  const contentMatch = /^\/(?:v1\/)?openrouter\/video\/([^/]+)\/content$/.exec(pathname);
  if (req.method === "GET" && contentMatch) {
    const jobId = encodeURIComponent(contentMatch[1] ?? "");
    const response = await fetch(`${openRouterBaseUrl()}/videos/${jobId}/content?index=0`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!response.ok) {
      writeJson(res, response.status, { error: { message: await response.text(), type: "openrouter_video_content_error", code: response.status } });
      return true;
    }
    res.writeHead(200, {
      "Content-Type": response.headers.get("content-type") ?? "video/mp4",
      "Content-Disposition": `attachment; filename="${jobId}.mp4"`,
    });
    if (response.body) {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        res.write(chunk);
      }
    }
    res.end();
    return true;
  }

  const statusMatch = /^\/(?:v1\/)?openrouter\/video\/([^/]+)$/.exec(pathname);
  if (req.method === "GET" && statusMatch) {
    const jobId = encodeURIComponent(statusMatch[1] ?? "");
    try {
      const status = await openRouterJson(key, `/videos/${jobId}`, { method: "GET" });
      writeJson(res, 200, { ok: true, source: "openrouter-video-status", status });
    } catch (err) {
      writeJson(res, 502, { error: { message: sanitizeError(err), type: "openrouter_video_status_error", code: 502 } });
    }
    return true;
  }

  return false;
}

export async function handleOpenRouterAnalytics(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const auth = checkAdminAuth(req, getConfig().adminSecret);
  if (!auth.ok) {
    writeJson(res, auth.reason === "not_configured" ? 503 : 401, {
      error: {
        message:
          auth.reason === "not_configured"
            ? "admin endpoints disabled - set CLAWDROUTER_ADMIN_SECRET"
            : `admin auth failed: ${auth.reason}`,
        type: auth.reason === "not_configured" ? "admin_not_configured" : "admin_auth",
        code: auth.reason === "not_configured" ? 503 : 401,
      },
    });
    return true;
  }

  const key = envFirst("OPENROUTER_MANAGEMENT_API_KEY", "OPENROUTER_ANALYTICS_API_KEY");
  if (!key) {
    writeJson(res, 503, {
      error: {
        message: "OpenRouter analytics disabled - set OPENROUTER_MANAGEMENT_API_KEY",
        type: "openrouter_analytics_not_configured",
        code: 503,
      },
    });
    return true;
  }

  const parsed = new URL(req.url ?? "/", "http://localhost");
  const date = parsed.searchParams.get("date") ?? undefined;
  const apiKeyHash = parsed.searchParams.get("apiKeyHash") ?? parsed.searchParams.get("api_key_hash") ?? undefined;
  const userId = parsed.searchParams.get("userId") ?? parsed.searchParams.get("user_id") ?? undefined;
  const client = new OpenRouterSdk(openRouterOptions(key));
  try {
    const activity = await client.analytics.getUserActivity({ date, apiKeyHash, userId });
    writeJson(res, 200, {
      ok: true,
      source: "openrouter-typescript-sdk",
      activity,
    });
  } catch (err) {
    writeJson(res, 502, {
      error: {
        message: sanitizeError(err),
        type: "openrouter_analytics_error",
        code: 502,
      },
    });
  }
  return true;
}
