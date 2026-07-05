import * as weave from "weave";
import type { LLM, Message, Role, Session, Tool, Turn, Usage } from "weave";

type LoggerLike = {
  info: (message: string) => void;
  warn: (message: string) => void;
};

type MinimalChatContentPart =
  | { type: "text"; text?: unknown }
  | { type: "image_url"; image_url?: { url?: unknown; detail?: unknown } }
  | Record<string, unknown>;

type MinimalChatMessage = {
  role?: unknown;
  content?: unknown;
  name?: unknown;
  tool_call_id?: unknown;
  tool_calls?: unknown;
};

export type WeaveTurn = Turn;
export type WeaveLLM = LLM;
export type WeaveTool = Tool;

type TraceState = {
  configured: boolean;
  enabled: boolean;
  initializing: boolean;
  project: string;
  agentName: string;
  captureContent: boolean;
  maxContentChars: number;
  lastError?: string;
};

type TurnMeta = {
  sessionId: string;
  requestedModel: string;
  routedModel: string;
  tier: string;
  reasoning: string;
  stream: boolean;
  provider?: string;
  route?: string;
};

type LlmMeta = {
  providerName: string;
  model: string;
  inputMessages: MinimalChatMessage[];
};

type SseCollector = {
  push: (chunk: string) => void;
  finish: () => { output: string; usage?: Usage };
};

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const FALSE_VALUES = new Set(["0", "false", "no", "off"]);

const state: TraceState = {
  configured: !!process.env.WANDB_API_KEY,
  enabled: false,
  initializing: false,
  project: resolveProject(),
  agentName: process.env.WEAVE_AGENT_NAME || "zk-router",
  captureContent: readBooleanEnv("WEAVE_CAPTURE_CONTENT", true),
  maxContentChars: readIntEnv("WEAVE_MAX_CONTENT_CHARS", 200_000),
};

function envFirst(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function readBooleanEnv(key: string, defaultValue: boolean): boolean {
  const value = process.env[key]?.trim().toLowerCase();
  if (!value) return defaultValue;
  if (TRUE_VALUES.has(value)) return true;
  if (FALSE_VALUES.has(value)) return false;
  return defaultValue;
}

function readIntEnv(key: string, defaultValue: number): number {
  const parsed = Number.parseInt(process.env[key] ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue;
}

function resolveProject(): string {
  const project = envFirst("WEAVE_PROJECT", "WANDB_PROJECT") ?? "zk-router";
  const entity = envFirst("WEAVE_ENTITY", "WANDB_ENTITY");
  if (entity && !project.includes("/")) return `${entity}/${project}`;
  return project;
}

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

function truncate(value: string): string {
  if (!state.captureContent) return "";
  if (value.length <= state.maxContentChars) return value;
  return `${value.slice(0, state.maxContentChars)}\n[truncated by WEAVE_MAX_CONTENT_CHARS]`;
}

function normalizeRole(role: unknown): Role {
  if (role === "assistant" || role === "tool" || role === "user") return role;
  return "system";
}

function contentToText(content: unknown): string {
  if (!state.captureContent) return "";
  if (typeof content === "string") return truncate(content);
  if (!Array.isArray(content)) return "";
  const pieces = content.flatMap((part: MinimalChatContentPart) => {
    if (part.type === "text" && typeof part.text === "string") return [part.text];
    if (part.type === "image_url") {
      const imageUrl = (part as { image_url?: { url?: unknown } }).image_url?.url;
      if (typeof imageUrl === "string") return [`[image:${imageUrl}]`];
    }
    return [];
  });
  return truncate(pieces.join("\n"));
}

function toWeaveMessages(messages: MinimalChatMessage[]): Message[] {
  return messages.map((message) => ({
    role: normalizeRole(message.role),
    content: contentToText(message.content),
    ...(typeof message.name === "string" ? { toolName: message.name } : {}),
    ...(typeof message.tool_call_id === "string" ? { toolCallId: message.tool_call_id } : {}),
  }));
}

function parseUsage(raw: unknown): Usage | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const usage = raw as Record<string, unknown>;
  const inputTokens = numberFrom(usage.input_tokens) ?? numberFrom(usage.prompt_tokens);
  const outputTokens = numberFrom(usage.output_tokens) ?? numberFrom(usage.completion_tokens);
  const reasoningTokens =
    numberFrom(usage.reasoning_tokens) ??
    numberFrom((usage.completion_tokens_details as Record<string, unknown> | undefined)?.reasoning_tokens) ??
    numberFrom((usage.output_tokens_details as Record<string, unknown> | undefined)?.reasoning_tokens);
  const cacheCreationInputTokens =
    numberFrom(usage.cache_creation_input_tokens) ??
    numberFrom((usage.prompt_tokens_details as Record<string, unknown> | undefined)?.cache_creation_tokens);
  const cacheReadInputTokens =
    numberFrom(usage.cache_read_input_tokens) ??
    numberFrom((usage.prompt_tokens_details as Record<string, unknown> | undefined)?.cached_tokens);
  const mapped: Usage = {};
  if (inputTokens !== undefined) mapped.inputTokens = inputTokens;
  if (outputTokens !== undefined) mapped.outputTokens = outputTokens;
  if (reasoningTokens !== undefined) mapped.reasoningTokens = reasoningTokens;
  if (cacheCreationInputTokens !== undefined) mapped.cacheCreationInputTokens = cacheCreationInputTokens;
  if (cacheReadInputTokens !== undefined) mapped.cacheReadInputTokens = cacheReadInputTokens;
  return Object.keys(mapped).length ? mapped : undefined;
}

function numberFrom(value: unknown): number | undefined {
  const num = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(num) ? num : undefined;
}

function extractOpenAiOutput(json: unknown): string {
  const payload = json as {
    output_text?: unknown;
    text?: unknown;
    choices?: Array<{
      message?: { content?: unknown; reasoning_content?: unknown };
      delta?: { content?: unknown; reasoning_content?: unknown };
      text?: unknown;
    }>;
  };
  if (typeof payload.output_text === "string") return payload.output_text;
  if (typeof payload.text === "string") return payload.text;
  const choice = payload.choices?.[0];
  const content = choice?.message?.content ?? choice?.delta?.content ?? choice?.text;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return contentToText(content);
  return "";
}

function extractOpenAiReasoning(json: unknown): string | undefined {
  const choice = (json as { choices?: Array<{ message?: { reasoning_content?: unknown }; delta?: { reasoning_content?: unknown } }> }).choices?.[0];
  const reasoning = choice?.message?.reasoning_content ?? choice?.delta?.reasoning_content;
  return typeof reasoning === "string" && reasoning ? truncate(reasoning) : undefined;
}

export async function initWeaveTracing(log: LoggerLike = console): Promise<void> {
  state.configured = !!process.env.WANDB_API_KEY;
  state.project = resolveProject();
  state.agentName = process.env.WEAVE_AGENT_NAME || "zk-router";
  state.captureContent = readBooleanEnv("WEAVE_CAPTURE_CONTENT", true);
  state.maxContentChars = readIntEnv("WEAVE_MAX_CONTENT_CHARS", 200_000);

  if (readBooleanEnv("WEAVE_DISABLED", false)) {
    state.enabled = false;
    state.lastError = "disabled by WEAVE_DISABLED";
    log.info("weave tracing: disabled by WEAVE_DISABLED");
    return;
  }

  if (!state.configured) {
    state.enabled = false;
    state.lastError = undefined;
    log.info("weave tracing: disabled (WANDB_API_KEY not set)");
    return;
  }

  if (state.enabled || state.initializing) return;

  state.initializing = true;
  try {
    await weave.init(state.project, {
      printCallLink: false,
      globalAttributes: {
        service: "zk-router",
        runtime: "node",
        environment: process.env.NODE_ENV ?? "development",
      },
      genai: {
        spanProcessor: process.env.WEAVE_SPAN_PROCESSOR === "simple" ? "simple" : "batch",
      },
    });
    state.enabled = true;
    state.lastError = undefined;
    log.info(`weave tracing: enabled project=${state.project} agent=${state.agentName} captureContent=${state.captureContent}`);
  } catch (err) {
    state.enabled = false;
    state.lastError = toError(err).message;
    log.warn(`weave tracing: init failed: ${state.lastError}`);
  } finally {
    state.initializing = false;
  }
}

export function getWeaveTracingStatus() {
  return {
    configured: state.configured,
    enabled: state.enabled,
    project: state.project,
    agentName: state.agentName,
    captureContent: state.captureContent,
    maxContentChars: state.maxContentChars,
    lastError: state.lastError,
  };
}

export async function flushWeaveTracing(): Promise<void> {
  if (!state.enabled) return;
  await weave.flushOTel().catch(() => undefined);
}

export async function withWeaveTurn<T>(
  meta: TurnMeta,
  fn: (turn: WeaveTurn | null) => Promise<T>,
): Promise<T> {
  if (!state.enabled) return fn(null);

  let session: Session | null = null;
  let turn: Turn | null = null;
  try {
    session = weave.startSession({
      agentName: state.agentName,
      model: meta.routedModel,
      sessionId: meta.sessionId,
    });
    turn = session.startTurn({ agentName: state.agentName, model: meta.routedModel });
    turn.setAttribute("zk_router.requested_model", meta.requestedModel);
    turn.setAttribute("zk_router.routed_model", meta.routedModel);
    turn.setAttribute("zk_router.tier", meta.tier);
    turn.setAttribute("zk_router.stream", meta.stream);
    if (meta.provider) turn.setAttribute("zk_router.provider", meta.provider);
    if (meta.route) turn.setAttribute("zk_router.route", meta.route);
    if (meta.reasoning) turn.addEvent("routing_decision", { reasoning: meta.reasoning.slice(0, 500) });

    const result = await fn(turn);
    turn.end();
    return result;
  } catch (err) {
    const error = toError(err);
    turn?.end({ error });
    throw err;
  } finally {
    session?.end();
  }
}

export function startWeaveLLM(turn: WeaveTurn | null | undefined, meta: LlmMeta): WeaveLLM | null {
  if (!state.enabled || !turn) return null;
  try {
    const llm = turn.startLLM({ model: meta.model, providerName: meta.providerName });
    llm.inputMessages = toWeaveMessages(meta.inputMessages);
    return llm;
  } catch {
    return null;
  }
}

export function recordOpenAiChatCompletion(llm: WeaveLLM | null | undefined, responseText: string): void {
  if (!llm) return;
  try {
    const json = JSON.parse(responseText) as unknown;
    const output = truncate(extractOpenAiOutput(json));
    const usage = parseUsage((json as { usage?: unknown }).usage);
    const reasoning = extractOpenAiReasoning(json);
    llm.record({
      ...(output ? { outputMessages: [{ role: "assistant", content: output }] } : {}),
      ...(usage ? { usage } : {}),
      ...(reasoning ? { reasoning: { content: reasoning } } : {}),
    });
  } catch {
    if (state.captureContent && responseText) llm.output(truncate(responseText));
  }
}

export function recordWeaveLLMResult(
  llm: WeaveLLM | null | undefined,
  opts: { output?: string; usage?: Usage; reasoning?: string },
): void {
  if (!llm) return;
  const output = opts.output ? truncate(opts.output) : "";
  const reasoning = opts.reasoning ? truncate(opts.reasoning) : "";
  llm.record({
    ...(output ? { outputMessages: [{ role: "assistant", content: output }] } : {}),
    ...(opts.usage ? { usage: opts.usage } : {}),
    ...(reasoning ? { reasoning: { content: reasoning } } : {}),
  });
}

export function endWeaveLLM(llm: WeaveLLM | null | undefined, err?: unknown): void {
  if (!llm) return;
  if (err) {
    llm.end({ error: toError(err) });
  } else {
    llm.end();
  }
}

export function createOpenAiSseCollector(): SseCollector {
  let buffer = "";
  let output = "";
  let usage: Usage | undefined;
  const append = (text: string) => {
    if (!state.captureContent || !text) return;
    if (output.length >= state.maxContentChars) return;
    output += text.slice(0, state.maxContentChars - output.length);
  };
  const consumeData = (data: string) => {
    if (!data || data === "[DONE]") return;
    try {
      const json = JSON.parse(data) as {
        choices?: Array<{ delta?: { content?: unknown; reasoning_content?: unknown }; text?: unknown }>;
        usage?: unknown;
      };
      const content = json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.text;
      if (typeof content === "string") append(content);
      const parsedUsage = parseUsage(json.usage);
      if (parsedUsage) usage = parsedUsage;
    } catch {
      // Ignore partial or provider-specific SSE payloads.
    }
  };
  const consumeBlock = (block: string) => {
    for (const line of block.split("\n")) {
      if (!line.startsWith("data:")) continue;
      consumeData(line.slice(5).trim());
    }
  };
  return {
    push(chunk: string) {
      buffer += chunk;
      let idx = buffer.indexOf("\n\n");
      while (idx !== -1) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        consumeBlock(block);
        idx = buffer.indexOf("\n\n");
      }
    },
    finish() {
      if (buffer) {
        consumeBlock(buffer);
        buffer = "";
      }
      return { output: truncate(output), usage };
    },
  };
}

export function startWeaveTool(
  turn: WeaveTurn | null | undefined,
  name: string,
  args?: unknown,
): WeaveTool | null {
  if (!state.enabled || !turn) return null;
  try {
    return turn.startTool({
      name,
      args: args === undefined ? undefined : truncate(JSON.stringify(args)),
    });
  } catch {
    return null;
  }
}

export function endWeaveTool(tool: WeaveTool | null | undefined, result?: unknown, err?: unknown): void {
  if (!tool) return;
  if (result !== undefined) {
    tool.result = typeof result === "string" ? truncate(result) : truncate(JSON.stringify(result));
  }
  if (err) {
    tool.end({ error: toError(err) });
  } else {
    tool.end();
  }
}

export function usageFromOpenAiShape(raw: unknown): Usage | undefined {
  return parseUsage(raw);
}
