/**
 * zk-router — Anthropic Transformer
 * Converts between OpenAI-compatible requests and Anthropic Messages API.
 */

import type { Transformer, TransformerContext } from "./types.js";

function extractSystem(messages: Array<Record<string, unknown>>): {
  system: string;
  messages: Array<Record<string, unknown>>;
} {
  let system = "";
  const rest: Array<Record<string, unknown>> = [];
  for (const msg of messages) {
    if (msg.role === "system" || msg.role === "developer") {
      system += (system ? "\n" : "") + String(msg.content ?? "");
    } else {
      rest.push(msg);
    }
  }
  return { system, messages: rest };
}

export class AnthropicTransformer implements Transformer {
  name = "anthropic";

  async transformRequestOut(
    request: Record<string, unknown>,
    _context: TransformerContext,
  ): Promise<Record<string, unknown>> {
    const messages = (request.messages as Array<Record<string, unknown>>) ?? [];
    const { system, messages: conv } = extractSystem(messages);

    const body: Record<string, unknown> = {
      model: request.model,
      max_tokens: (request.max_tokens as number) ?? 4096,
      messages: conv.map((m) => {
        if (m.role === "assistant" && m.tool_calls) {
          const contentBlocks: Array<Record<string, unknown>> = [];
          if (m.content) contentBlocks.push({ type: "text", text: String(m.content) });
          for (const tc of m.tool_calls as Array<Record<string, unknown>>) {
            const fn = tc.function as Record<string, unknown> ?? {};
            contentBlocks.push({
              type: "tool_use",
              id: tc.id,
              name: fn.name,
              input: JSON.parse(String(fn.arguments ?? "{}")),
            });
          }
          return { role: "assistant", content: contentBlocks };
        }
        if (m.role === "tool") {
          return {
            role: "user",
            content: [{ type: "tool_result", tool_use_id: m.tool_call_id, content: String(m.content ?? "") }],
          };
        }
        return { role: m.role, content: String(m.content ?? "") };
      }),
      stream: request.stream ?? false,
    };

    if (request.temperature !== undefined) body.temperature = request.temperature;
    if (system) body.system = system;

    return body;
  }

  async auth(
    request: Record<string, unknown>,
    context: TransformerContext,
  ): Promise<Record<string, unknown>> {
    const apiKey = context.apiKey as string;
    if (!apiKey) return request;
    request.headers = {
      ...(request.headers as Record<string, string> ?? {}),
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    };
    return request;
  }

  get endPoint(): string {
    return "https://api.anthropic.com/v1/messages";
  }
}