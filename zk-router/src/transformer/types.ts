/**
 * zk-router — Transformer Types
 * Adapted from Claude Code Router's transformer pipeline.
 */

export interface TransformerContext {
  [key: string]: unknown;
}

export interface Transformer {
  /** Transform the outgoing request to the provider's native format. */
  transformRequestOut?: (
    request: Record<string, unknown>,
    context: TransformerContext,
  ) => Promise<Record<string, unknown>>;

  /** Transform the incoming response from provider back to OpenAI format. */
  transformResponseIn?: (
    response: Response,
    context?: TransformerContext,
  ) => Promise<Response>;

  /** The provider's base URL endpoint. */
  endPoint?: string;

  /** Transformer name for identification. */
  name?: string;

  /** Apply authentication to the request. */
  auth?: (request: Record<string, unknown>, context: TransformerContext) => Promise<Record<string, unknown>>;
}

export interface TransformerConstructor {
  new (options?: Record<string, unknown>): Transformer;
  TransformerName?: string;
}