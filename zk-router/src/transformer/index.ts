/**
 * zk-router — Transformer Registry
 * Adapted from Claude Code Router's transformer pipeline.
 *
 * Each transformer converts between the OpenAI-compatible format used by
 * zk-router and a provider's native API format.
 */

import type { Transformer, TransformerConstructor, TransformerContext } from "./types.js";
import { AnthropicTransformer } from "./anthropic.js";
import { logger } from "../logger.js";

export type { Transformer, TransformerContext, TransformerConstructor } from "./types.js";

/** Map of provider name → Transformer instance. */
const transformers = new Map<string, Transformer>();

// Register built-in transformers
function registerDefaults(): void {
  const builtins: Array<TransformerConstructor> = [
    AnthropicTransformer as unknown as TransformerConstructor,
  ];

  for (const Ctor of builtins) {
    const name = Ctor.TransformerName ?? Ctor.name.replace("Transformer", "").toLowerCase();
    const instance = new Ctor();
    transformers.set(name, instance);
  }
}

registerDefaults();

/**
 * Get the transformer for a given provider.
 */
export function getTransformer(provider: string): Transformer | undefined {
  const key = provider.toLowerCase();
  return transformers.get(key);
}

/**
 * Register a custom transformer.
 */
export function registerTransformer(name: string, transformer: Transformer): void {
  transformers.set(name.toLowerCase(), transformer);
}

/**
 * Transform an outgoing request from OpenAI format to the provider's format.
 */
export async function transformRequest(
  provider: string,
  request: Record<string, unknown>,
  context: TransformerContext,
): Promise<{ body: Record<string, unknown>; endpoint: string; headers: Record<string, string> }> {
  const transformer = getTransformer(provider);

  let body = request;
  let endpoint = "";
  let headers: Record<string, string> = { "Content-Type": "application/json" };

  if (transformer) {
    if (transformer.transformRequestOut) {
      body = await transformer.transformRequestOut(body, context);
    }
    endpoint = transformer.endPoint ?? "";
    if (transformer.auth) {
      const authed = await transformer.auth({ body, headers }, context);
      headers = (authed.headers as Record<string, string>) ?? headers;
      body = (authed.body as Record<string, unknown>) ?? body;
    }
  } else {
    // Default: pass through as-is (OpenRouter, OpenAI-compatible)
    endpoint = `https://openrouter.ai/api/v1/chat/completions`;
    const apiKey = context.apiKey as string;
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }
  }

  logger.debug(`Transformed request for ${provider}: endpoint=${endpoint}`);

  return { body, endpoint, headers };
}

/**
 * List all registered transformers.
 */
export function listTransformers(): string[] {
  return Array.from(transformers.keys());
}