/**
 * zk-router — Model Registry
 *
 * Curated model pricing + alias map for the smart router. Pricing is
 * in USD per 1M tokens (input / output). Aliases are resolved in
 * /v1/chat/completions and in the CLI (`/model sonnet`).
 *
 * Add a model by appending to MODEL_REGISTRY. The router picks the
 * cheapest model that satisfies the tier and any per-model constraints
 * (context window, free-tier cap, etc.).
 */

import type { ModelPricing } from "./router/selector.js";

export interface ModelEntry {
  /** Model id in OpenAI-compatible format (e.g. "openai/gpt-5.2"). */
  id: string;
  /** Human-friendly display name. */
  name: string;
  /** Provider name (e.g. "openai", "anthropic", "google"). */
  provider: string;
  /** Per-1M-token input price (USD). */
  inputPrice: number;
  /** Per-1M-token output price (USD). */
  outputPrice: number;
  /** Context window in tokens. */
  contextWindow: number;
  /** Curated tier. */
  tier: "budget" | "mid" | "premium";
  /** Input/output modality. Defaults to "text" if omitted. */
  modality?: "text" | "image" | "video" | "audio" | "embedding";
  /** True if the model is free on OpenRouter. */
  free?: boolean;
  /** True if the model has tool/function-calling support. */
  supportsTools?: boolean;
  /** True if the model is a reasoning model (o3, deepseek-reasoner). */
  reasoning?: boolean;
  /** Default aliases (short names that resolve to this model). */
  aliases?: string[];
  /** Whether to enable in the default model list. */
  enabled?: boolean;
  /** Upstream transport route. */
  route?: "openrouter" | "redpill" | "fireworks" | "xai" | "ollama";
  /** Concrete upstream model when the public id is a zk-router synthetic alias. */
  upstreamModel?: string;
  /** Privacy-preserving confidential inference metadata. */
  confidential?: boolean;
  /** True when traffic routes through a TEE-protected gateway. */
  gatewayProtected?: boolean;
  tee?: boolean;
  /** RedPill attestation backend shape, when known. */
  attestationProvider?: "phala" | "near-ai" | "chutes" | "redpill";
  /** Public verifier metadata for clients that want to deep-link proofs. */
  teeVerifier?: {
    network: "sepolia" | "automata-mainnet";
    proofStore?: string;
  };
  uncensored?: boolean;
  /** Operational capabilities surfaced to the UI. */
  privateInference?: boolean;
  supportsAttestation?: boolean;
  supportsRequestSignature?: boolean;
  holderOnly?: boolean;
  directApi?: boolean;
  capabilities?: string[];
  /** Free-form source tag for runtime-injected model sets. */
  source?: "registry" | "redpill" | "fireworks" | "xai" | "ollama" | "private";
  /** True when this is an OpenRouter private-model slug configured by the operator. */
  privateModel?: boolean;
  /** OpenRouter virtual variant suffix, if this entry is derived from a base model. */
  variant?: "free" | "extended" | "nitro" | "online" | "thinking" | "floor";
}

const STATIC_MODEL_REGISTRY: ModelEntry[] = [
  // ═══════════════════════════════════════════════════════════════════
  // Budget / free — text
  // ═══════════════════════════════════════════════════════════════════
  { id: "nvidia/gpt-oss-120b:free",              name: "GPT-OSS 120B (free)",          provider: "nvidia",      inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text", aliases: ["free", "oss"] },
  { id: "openai/gpt-oss-120b:free",              name: "OpenAI GPT-OSS 120B (free)",   provider: "openai",      inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text", aliases: ["gpt-free", "gpt-oss-free", "openai-oss-free"] },
  { id: "nvidia/gpt-oss-20b:free",               name: "GPT-OSS 20B (free)",           provider: "nvidia",      inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text" },
  { id: "nvidia/llama-nemotron-rerank-vl-1b-v2:free", name: "Nemotron Rerank VL 1B (free)", provider: "nvidia", inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text" },
  { id: "nex-agi/nex-n2-pro:free",               name: "Nex N2 Pro (free)",            provider: "nex-agi",     inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text" },
  { id: "nvidia/nemotron-3.5-content-safety:free", name: "Nemotron 3.5 Safety (free)", provider: "nvidia",      inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text" },
  { id: "nvidia/nemotron-3-ultra-550b-a55b:free",  name: "Nemotron 3 Ultra 550B (free)", provider: "nvidia",    inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text", aliases: ["nvidia-free", "nemotron-ultra-free", "ultra-free"] },
  { id: "nvidia/nemotron-3-super-120b-a12b:free", name: "Nemotron 3 Super 120B (free)", provider: "nvidia",     inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text", aliases: ["nvidia-super-free", "nemotron-super-free", "super-free"] },
  { id: "nvidia/nemotron-3-nano-30b-a3b:free",    name: "Nemotron 3 Nano 30B (free)",  provider: "nvidia",      inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text", aliases: ["nvidia-nano-free", "nemotron-nano-free", "nano-free"] },
  { id: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", name: "Nemotron 3 Nano Omni (free)", provider: "nvidia", inputPrice: 0, outputPrice: 0, contextWindow: 131_000, tier: "budget", free: true, modality: "text" },
  { id: "poolside/laguna-m.1:free",               name: "Poolside Laguna M.1 (free)",  provider: "poolside",    inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text", reasoning: true, aliases: ["poolside-free", "laguna-free", "laguna-m"], capabilities: ["streaming_usage", "reasoning_tokens"] },
  { id: "poolside/laguna-xs.2:free",              name: "Poolside Laguna XS.2 (free)", provider: "poolside",    inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text", reasoning: true, aliases: ["laguna-xs", "laguna-xs-free"], capabilities: ["streaming_usage", "reasoning_tokens"] },
  { id: "google/gemma-4-31b-it:free",             name: "Gemma 4 31B IT (free)",       provider: "google",      inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text", reasoning: true, aliases: ["gemma-free", "gemma-4-free", "google-gemma-free"], capabilities: ["streaming_usage", "reasoning_tokens"] },
  { id: "nousresearch/hermes-3-llama-3.1-405b:free", name: "Hermes 3 405B (free)",    provider: "nous",         inputPrice: 0,    outputPrice: 0,    contextWindow: 131_000,  tier: "budget",  free: true, modality: "text" },
  { id: "ibm-granite/granite-4.1-8b",            name: "IBM Granite 4.1 8B",           provider: "ibm",         inputPrice: 0.10, outputPrice: 0.30, contextWindow: 131_000,  tier: "budget",  modality: "text" },
  { id: "openrouter/free",                        name: "OpenRouter Free Router",       provider: "openrouter",  inputPrice: 0,    outputPrice: 0,    contextWindow: 1_000_000,tier: "budget",  modality: "text", aliases: ["free-router"] },
  { id: "google/gemini-2.5-flash",               name: "Gemini 2.5 Flash",             provider: "google",      inputPrice: 0.30, outputPrice: 2.50, contextWindow: 1_000_000,tier: "budget",  supportsTools: true, modality: "text", aliases: ["flash", "gemini"] },
  { id: "openai/gpt-mini-latest",                name: "GPT Mini (latest)",             provider: "openai",      inputPrice: 0.15, outputPrice: 0.60, contextWindow: 128_000,  tier: "budget",  supportsTools: true, modality: "text" },
  { id: "~openai/gpt-mini-latest",               name: "GPT Mini (dynamic)",            provider: "openai",      inputPrice: 0.15, outputPrice: 0.60, contextWindow: 128_000,  tier: "budget",  supportsTools: true, modality: "text" },
  { id: "google/gemini-flash-latest",            name: "Gemini Flash (latest)",         provider: "google",      inputPrice: 0.30, outputPrice: 2.50, contextWindow: 1_000_000,tier: "budget",  supportsTools: true, modality: "text" },
  { id: "~google/gemini-flash-latest",           name: "Gemini Flash (dynamic)",        provider: "google",      inputPrice: 0.30, outputPrice: 2.50, contextWindow: 1_000_000,tier: "budget",  supportsTools: true, modality: "text" },
  { id: "moonshotai/kimi-k2.5-instruct",         name: "Kimi K2.5 Instruct",           provider: "moonshot",    inputPrice: 0.60, outputPrice: 2.50, contextWindow: 262_000,  tier: "budget",  supportsTools: true, modality: "text", aliases: ["kimi"] },
  { id: "moonshotai/kimi-latest",                name: "Kimi (latest)",                 provider: "moonshot",    inputPrice: 0.60, outputPrice: 2.50, contextWindow: 262_000,  tier: "budget",  supportsTools: true, modality: "text" },
  { id: "~moonshotai/kimi-latest",               name: "Kimi (dynamic)",                provider: "moonshot",    inputPrice: 0.60, outputPrice: 2.50, contextWindow: 262_000,  tier: "budget",  supportsTools: true, modality: "text" },
  { id: "stepfun/step-3.7-flash",                name: "StepFun Step 3.7 Flash",        provider: "stepfun",     inputPrice: 0.50, outputPrice: 2.00, contextWindow: 262_000,  tier: "budget",  supportsTools: true, modality: "text" },

  // ═══════════════════════════════════════════════════════════════════
  // Budget — audio / speech / transcription
  // ═══════════════════════════════════════════════════════════════════
  { id: "openai/whisper-large-v3-turbo",         name: "Whisper Large v3 Turbo",        provider: "openai",      inputPrice: 0.003,outputPrice: 0,    contextWindow: 30_000,   tier: "budget",  modality: "audio", aliases: ["whisper"] },
  { id: "openai/gpt-4o-mini-transcribe",         name: "GPT-4o Mini Transcribe",        provider: "openai",      inputPrice: 0.003,outputPrice: 0.006,contextWindow: 128_000,  tier: "budget",  modality: "audio" },
  { id: "nvidia/parakeet-tdt-0.6b-v3",          name: "Parakeet TDT 0.6B v3",          provider: "nvidia",      inputPrice: 0.004,outputPrice: 0,    contextWindow: 10_000,   tier: "budget",  modality: "audio" },
  { id: "qwen/qwen3-asr-flash-2026-02-10",       name: "Qwen3 ASR Flash",               provider: "qwen",        inputPrice: 0.003,outputPrice: 0,    contextWindow: 10_000,   tier: "budget",  modality: "audio" },
  { id: "google/chirp-3",                        name: "Google Chirp 3",                provider: "google",      inputPrice: 0.004,outputPrice: 0,    contextWindow: 10_000,   tier: "budget",  modality: "audio" },
  { id: "mistralai/voxtral-mini-transcribe",     name: "Voxtral Mini Transcribe",       provider: "mistralai",   inputPrice: 0.004,outputPrice: 0,    contextWindow: 10_000,   tier: "budget",  modality: "audio" },

  // ═══════════════════════════════════════════════════════════════════
  // Budget — embedding
  // ═══════════════════════════════════════════════════════════════════
  { id: "google/gemini-embedding-2",             name: "Gemini Embedding 2",            provider: "google",      inputPrice: 0.10, outputPrice: 0.10, contextWindow: 32_000,   tier: "budget",  modality: "embedding" },

  // ═══════════════════════════════════════════════════════════════════
  // Mid-tier — text
  // ═══════════════════════════════════════════════════════════════════
  { id: "deepseek/deepseek-chat",                name: "DeepSeek Chat",                 provider: "deepseek",    inputPrice: 0.27, outputPrice: 1.10, contextWindow: 128_000,  tier: "mid",     supportsTools: true, modality: "text", aliases: ["deepseek"] },
  { id: "deepseek/deepseek-chat-v3.1",           name: "DeepSeek Chat V3.1",            provider: "deepseek",    inputPrice: 0.27, outputPrice: 1.10, contextWindow: 128_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "openai/gpt-4o-mini",                    name: "GPT-4o mini",                   provider: "openai",      inputPrice: 0.15, outputPrice: 0.60, contextWindow: 128_000,  tier: "mid",     supportsTools: true, modality: "text", aliases: ["gpt-mini", "mini"] },
  { id: "openai/gpt-chat-latest",                name: "GPT Chat (latest)",             provider: "openai",      inputPrice: 5.00, outputPrice: 25.00,contextWindow: 400_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "anthropic/claude-haiku-4.5",            name: "Claude Haiku 4.5",              provider: "anthropic",   inputPrice: 1.00, outputPrice: 5.00, contextWindow: 200_000,  tier: "mid",     supportsTools: true, modality: "text", aliases: ["haiku"] },
  { id: "anthropic/claude-haiku-latest",         name: "Claude Haiku (latest)",         provider: "anthropic",   inputPrice: 1.00, outputPrice: 5.00, contextWindow: 200_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "~anthropic/claude-haiku-latest",        name: "Claude Haiku (dynamic)",        provider: "anthropic",   inputPrice: 1.00, outputPrice: 5.00, contextWindow: 200_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "clawd/grok",                            name: "Clawd Grok Mode",               provider: "clawd",       inputPrice: 5.00, outputPrice: 20.00,contextWindow: 1_000_000,tier: "premium", supportsTools: true, reasoning: true, modality: "text", aliases: ["grok", "clawd-grok"], route: "xai", upstreamModel: "grok-4.3", holderOnly: true, directApi: true, capabilities: ["responses", "reasoning", "code_execution", "multi_agent", "image", "video"], source: "xai" },
  { id: "xai/grok-4-fast",                       name: "Grok 4 Fast",                   provider: "xai",         inputPrice: 0.20, outputPrice: 0.50, contextWindow: 131_000,  tier: "mid",     supportsTools: true, modality: "text", aliases: ["grok-fast"], route: "xai", holderOnly: true, directApi: true, capabilities: ["responses"], source: "xai" },
  { id: "x-ai/grok-4.1-fast",                    name: "Grok 4.1 Fast",                 provider: "xai",         inputPrice: 2.00, outputPrice: 8.00, contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text", aliases: ["grok-4.1"], route: "xai", holderOnly: true, directApi: true, capabilities: ["responses"], source: "xai" },
  { id: "x-ai/grok-build-0.1",                   name: "Grok Build 0.1",                provider: "xai",         inputPrice: 2.00, outputPrice: 8.00, contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text", aliases: ["grok-build", "build"], route: "xai", holderOnly: true, directApi: true, capabilities: ["responses", "build"], source: "xai" },
  { id: "x-ai/grok-code-fast-1",                 name: "Grok Code Fast 1",              provider: "xai",         inputPrice: 3.00, outputPrice: 12.00,contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text", aliases: ["grok-code", "code-fast"], route: "xai", holderOnly: true, directApi: true, capabilities: ["responses", "code_execution"], source: "xai" },
  { id: "anthropic/claude-sonnet-4.5",           name: "Claude Sonnet 4.5",             provider: "anthropic",   inputPrice: 3.00, outputPrice: 15.00,contextWindow: 200_000,  tier: "mid",     supportsTools: true, modality: "text", aliases: ["sonnet"] },
  { id: "qwen/qwen3.7-plus",                     name: "Qwen 3.7 Plus",                 provider: "qwen",        inputPrice: 0.80, outputPrice: 3.20, contextWindow: 131_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "qwen/qwen3.7-max",                      name: "Qwen 3.7 Max",                  provider: "qwen",        inputPrice: 2.00, outputPrice: 8.00, contextWindow: 131_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "minimax/minimax-m2",                     name: "MiniMax M2",                   provider: "minimax",     inputPrice: 1.00, outputPrice: 4.00, contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text" },
  { id: "minimax/minimax-m2.1",                   name: "MiniMax M2.1",                 provider: "minimax",     inputPrice: 1.00, outputPrice: 4.00, contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text" },
  { id: "minimax/minimax-m3",                     name: "MiniMax M3",                   provider: "minimax",     inputPrice: 1.00, outputPrice: 4.00, contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text" },
  { id: "nvidia/nemotron-3-ultra-550b-a55b",      name: "Nemotron 3 Ultra 550B",        provider: "nvidia",      inputPrice: 1.00, outputPrice: 3.00, contextWindow: 131_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "nvidia/nemotron-3-nano-30b-a3b",         name: "Nemotron 3 Nano 30B",          provider: "nvidia",      inputPrice: 0.30, outputPrice: 1.00, contextWindow: 131_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "sourceful/riverflow-v2.5-fast",          name: "Riverflow V2.5 Fast",          provider: "sourceful",   inputPrice: 1.00, outputPrice: 3.00, contextWindow: 200_000,  tier: "mid",     modality: "text" },
  { id: "google/gemini-3.5-flash",               name: "Gemini 3.5 Flash",              provider: "google",      inputPrice: 0.50, outputPrice: 4.00, contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text" },
  { id: "google/gemini-3-flash-preview",         name: "Gemini 3 Flash Preview",        provider: "google",      inputPrice: 0.50, outputPrice: 4.00, contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text" },
  { id: "z-ai/glm-5.2",                          name: "GLM-5.2",                       provider: "z-ai",        inputPrice: 1.20, outputPrice: 4.00, contextWindow: 200_000,  tier: "mid",     supportsTools: true, modality: "text", aliases: ["glm", "glm5"] },
  { id: "moonshotai/kimi-k2.7-code",              name: "Kimi K2.7 Code",              provider: "moonshot",    inputPrice: 0.80, outputPrice: 3.20, contextWindow: 262_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "mistralai/mistral-medium-3-5",           name: "Mistral Medium 3.5",           provider: "mistralai",   inputPrice: 2.00, outputPrice: 8.00, contextWindow: 262_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "mistralai/mistral-small-creative",       name: "Mistral Small Creative",       provider: "mistralai",   inputPrice: 1.00, outputPrice: 3.00, contextWindow: 262_000,  tier: "mid",     supportsTools: true, modality: "text" },
  { id: "google/gemini-pro-latest",               name: "Gemini Pro (latest)",          provider: "google",      inputPrice: 1.25, outputPrice: 10.00,contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text" },
  { id: "~google/gemini-pro-latest",              name: "Gemini Pro (dynamic)",         provider: "google",      inputPrice: 1.25, outputPrice: 10.00,contextWindow: 1_000_000,tier: "mid",     supportsTools: true, modality: "text" },

  // ═══════════════════════════════════════════════════════════════════
  // Mid-tier — audio / TTS
  // ═══════════════════════════════════════════════════════════════════
  { id: "x-ai/grok-voice-tts-1.0",              name: "Grok Voice TTS 1.0",            provider: "xai",         inputPrice: 1.00, outputPrice: 1.00, contextWindow: 32_000,   tier: "mid",     modality: "audio", route: "xai", holderOnly: true, directApi: true, capabilities: ["voice"], source: "xai" },

  // ═══════════════════════════════════════════════════════════════════
  // Premium / reasoning / frontier — text
  // ═══════════════════════════════════════════════════════════════════
  { id: "anthropic/claude-opus-4.5",             name: "Claude Opus 4.5",               provider: "anthropic",   inputPrice: 15.00,outputPrice: 75.00,contextWindow: 200_000,  tier: "premium", supportsTools: true, modality: "text", aliases: ["opus"] },
  { id: "anthropic/claude-opus-4.7-fast",        name: "Claude Opus 4.7 Fast",          provider: "anthropic",   inputPrice: 15.00,outputPrice: 75.00,contextWindow: 200_000,  tier: "premium", supportsTools: true, modality: "text" },
  { id: "anthropic/claude-opus-4.8-fast",        name: "Claude Opus 4.8 Fast",          provider: "anthropic",   inputPrice: 15.00,outputPrice: 75.00,contextWindow: 200_000,  tier: "premium", supportsTools: true, modality: "text" },
  { id: "anthropic/claude-fable-5",              name: "Claude Fable 5",                provider: "anthropic",   inputPrice: 15.00,outputPrice: 75.00,contextWindow: 200_000,  tier: "premium", supportsTools: true, modality: "text" },
  { id: "~anthropic/claude-fable-latest",        name: "Claude Fable (dynamic)",        provider: "anthropic",   inputPrice: 15.00,outputPrice: 75.00,contextWindow: 200_000,  tier: "premium", supportsTools: true, modality: "text" },
  { id: "openai/o3",                             name: "OpenAI o3",                     provider: "openai",      inputPrice: 10.00,outputPrice: 40.00,contextWindow: 200_000,  tier: "premium", reasoning: true, modality: "text",  aliases: ["o3"] },
  { id: "openai/gpt-5.2",                        name: "GPT-5.2",                       provider: "openai",      inputPrice: 5.00, outputPrice: 25.00,contextWindow: 400_000,  tier: "premium", supportsTools: true, modality: "text", aliases: ["gpt5", "gpt"] },
  { id: "openai/gpt-5.2-chat",                   name: "GPT-5.2 Chat",                  provider: "openai",      inputPrice: 5.00, outputPrice: 25.00,contextWindow: 400_000,  tier: "premium", supportsTools: true, modality: "text" },
  { id: "openai/gpt-5.1-codex-max",              name: "GPT-5.1 Codex Max",             provider: "openai",      inputPrice: 5.00, outputPrice: 25.00,contextWindow: 400_000,  tier: "premium", supportsTools: true, modality: "text", aliases: ["codex"] },
  { id: "google/gemini-2.5-pro",                 name: "Gemini 2.5 Pro",                provider: "google",      inputPrice: 1.25, outputPrice: 10.00,contextWindow: 1_000_000,tier: "premium", supportsTools: true, modality: "text", aliases: ["pro", "gemini-pro"] },
  { id: "x-ai/grok-4.3",                        name: "Grok 4.3",                      provider: "xai",         inputPrice: 5.00, outputPrice: 20.00,contextWindow: 1_000_000,tier: "premium", supportsTools: true, reasoning: true, modality: "text", aliases: ["grok-4.3"], route: "xai", holderOnly: true, directApi: true, capabilities: ["responses", "reasoning", "code_execution"], source: "xai" },
  { id: "x-ai/grok-4.20-multi-agent",           name: "Grok 4.20 Multi-Agent",          provider: "xai",         inputPrice: 5.00, outputPrice: 20.00,contextWindow: 2_000_000,tier: "premium", supportsTools: true, reasoning: true, modality: "text", aliases: ["grok-multi", "multi-agent", "grok-agents"], route: "xai", holderOnly: true, directApi: true, capabilities: ["responses", "multi_agent", "web_search", "x_search", "code_execution"], source: "xai" },
  { id: "deepseek/deepseek-v3.2",                name: "DeepSeek V3.2",                 provider: "deepseek",    inputPrice: 2.00, outputPrice: 8.00, contextWindow: 128_000,  tier: "premium", supportsTools: true, modality: "text" },
  { id: "mistralai/devstral-2512",               name: "Devstral 2512",                 provider: "mistralai",   inputPrice: 5.00, outputPrice: 20.00,contextWindow: 262_000,  tier: "premium", supportsTools: true, modality: "text", aliases: ["devstral"] },
  { id: "sourceful/riverflow-v2.5-pro",          name: "Riverflow V2.5 Pro",            provider: "sourceful",   inputPrice: 3.00, outputPrice: 12.00,contextWindow: 200_000,  tier: "premium", modality: "text" },
  { id: "openrouter/fusion",                     name: "OpenRouter Fusion",             provider: "openrouter",  inputPrice: 5.00, outputPrice: 25.00,contextWindow: 1_000_000,tier: "premium", modality: "text", aliases: ["fusion"] },

  // ═══════════════════════════════════════════════════════════════════
  // Premium — image generation
  // ═══════════════════════════════════════════════════════════════════
  { id: "x-ai/grok-imagine-image-quality",      name: "Grok Imagine Image",            provider: "xai",         inputPrice: 5.00, outputPrice: 5.00, contextWindow: 131_000,  tier: "premium", modality: "image", aliases: ["grok-image", "imagine"], route: "xai", holderOnly: true, directApi: true, capabilities: ["image_generation", "image_editing"], source: "xai" },
  { id: "black-forest-labs/flux.2-max",         name: "Flux.2 Max",                    provider: "bfl",         inputPrice: 5.00, outputPrice: 5.00, contextWindow: 32_000,   tier: "premium", modality: "image" },
  { id: "microsoft/mai-image-2.5",              name: "Microsoft MAI Image 2.5",       provider: "microsoft",   inputPrice: 4.00, outputPrice: 4.00, contextWindow: 32_000,   tier: "premium", modality: "image" },

  // ═══════════════════════════════════════════════════════════════════
  // Premium — video generation
  // ═══════════════════════════════════════════════════════════════════
  { id: "x-ai/grok-imagine-video",              name: "Grok Imagine Video",             provider: "xai",         inputPrice: 10.00,outputPrice: 10.00,contextWindow: 131_000,  tier: "premium", modality: "video", aliases: ["grok-video"], route: "xai", holderOnly: true, directApi: true, capabilities: ["video_generation", "image_to_video", "reference_to_video", "video_editing", "video_extension"], source: "xai" },
  { id: "kwaivgi/kling-v3.0-pro",               name: "Kling v3.0 Pro",                provider: "kwaivgi",     inputPrice: 12.00,outputPrice: 12.00,contextWindow: 32_000,   tier: "premium", modality: "video" },
  { id: "kwaivgi/kling-v3.0-std",               name: "Kling v3.0 Standard",           provider: "kwaivgi",     inputPrice: 6.00, outputPrice: 6.00, contextWindow: 32_000,   tier: "mid",     modality: "video" },
];

const OLLAMA_COMMON_CAPABILITIES = ["local", "ollama", "openai_compatible", "streaming", "solana"];

const OLLAMA_MODEL_REGISTRY: ModelEntry[] = [
  {
    id: "8bit/solana-trading-factory:8b-lora-20260620",
    name: "Solana Trading Factory 8B LoRA",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 32_000,
    tier: "mid",
    modality: "text",
    free: true,
    reasoning: true,
    aliases: ["trading-factory-lora", "solana-trading-lora", "clawd-trading-lora"],
    enabled: true,
    route: "ollama",
    upstreamModel: "8bit/solana-trading-factory:8b-lora-20260620",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "trading", "lora"],
    source: "ollama",
  },
  {
    id: "8bit/solana-trading-factory:latest",
    name: "Solana Trading Factory",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 32_000,
    tier: "mid",
    modality: "text",
    free: true,
    reasoning: true,
    aliases: ["trading-factory", "solana-trading", "clawd-trading"],
    enabled: true,
    route: "ollama",
    upstreamModel: "8bit/solana-trading-factory:latest",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "trading"],
    source: "ollama",
  },
  {
    id: "8bit/solana-trading-factory:preview",
    name: "Solana Trading Factory Preview",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 32_000,
    tier: "mid",
    modality: "text",
    free: true,
    reasoning: true,
    aliases: ["trading-factory-preview", "solana-trading-preview"],
    enabled: true,
    route: "ollama",
    upstreamModel: "8bit/solana-trading-factory:preview",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "trading", "preview"],
    source: "ollama",
  },
  {
    id: "8bit/solana-clawd-core-ai:1.5b-merged-20260620",
    name: "Solana Clawd Core AI 1.5B Merged",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 32_000,
    tier: "budget",
    modality: "text",
    free: true,
    aliases: ["clawd-core-merged", "core-ai-merged", "solana-clawd-core-merged"],
    enabled: true,
    route: "ollama",
    upstreamModel: "8bit/solana-clawd-core-ai:1.5b-merged-20260620",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "fast"],
    source: "ollama",
  },
  {
    id: "8bit/solana-clawd-core-ai:latest",
    name: "Solana Clawd Core AI",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 32_000,
    tier: "budget",
    modality: "text",
    free: true,
    aliases: ["clawd-core", "core-ai", "solana-clawd-core"],
    enabled: true,
    route: "ollama",
    upstreamModel: "8bit/solana-clawd-core-ai:latest",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "fast"],
    source: "ollama",
  },
  {
    id: "8bit/solana-clawd-core-ai:preview",
    name: "Solana Clawd Core AI Preview",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 32_000,
    tier: "budget",
    modality: "text",
    free: true,
    aliases: ["clawd-core-preview", "core-ai-preview", "solana-clawd-core-preview"],
    enabled: true,
    route: "ollama",
    upstreamModel: "8bit/solana-clawd-core-ai:preview",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "fast", "preview"],
    source: "ollama",
  },
  {
    id: "8bit/solana-clawd:preview",
    name: "Solana Clawd Preview",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 32_000,
    tier: "budget",
    modality: "text",
    free: true,
    aliases: ["clawd-preview", "solana-clawd-preview", "clawd-local"],
    enabled: true,
    route: "ollama",
    upstreamModel: "8bit/solana-clawd:preview",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "preview"],
    source: "ollama",
  },
  {
    id: "8bit/DeepSolana:latest",
    name: "DeepSolana",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 32_000,
    tier: "mid",
    modality: "text",
    free: true,
    reasoning: true,
    aliases: ["deepsolana", "deep-solana", "deep_solana", "solana-deep"],
    enabled: true,
    route: "ollama",
    upstreamModel: "8bit/DeepSolana:latest",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "reasoning", "solana-research"],
    source: "ollama",
  },
  {
    id: "hermes3:8b",
    name: "Hermes 3 8B",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 128_000,
    tier: "mid",
    modality: "text",
    free: true,
    supportsTools: true,
    aliases: ["hermes3", "hermes3-8b", "hermes-local"],
    enabled: true,
    route: "ollama",
    upstreamModel: "hermes3:8b",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "tools"],
    source: "ollama",
  },
  {
    id: "qwen2.5:1.5b",
    name: "Qwen 2.5 1.5B",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 32_000,
    tier: "budget",
    modality: "text",
    free: true,
    aliases: ["qwen-local", "qwen2.5", "qwen2.5-1.5b"],
    enabled: true,
    route: "ollama",
    upstreamModel: "qwen2.5:1.5b",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "fast"],
    source: "ollama",
  },
  {
    id: "nemotron3:33b",
    name: "Nemotron 3 33B",
    provider: "ollama",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 128_000,
    tier: "premium",
    modality: "text",
    free: true,
    reasoning: true,
    aliases: ["nemotron3", "nemotron-33b", "nemo-clawd"],
    enabled: true,
    route: "ollama",
    upstreamModel: "nemotron3:33b",
    directApi: true,
    capabilities: [...OLLAMA_COMMON_CAPABILITIES, "reasoning", "nvidia"],
    source: "ollama",
  },
];

export const MODEL_REGISTRY: ModelEntry[] = [...OLLAMA_MODEL_REGISTRY, ...STATIC_MODEL_REGISTRY];

const REDPILL_API_BASE = "https://api.redpill.ai/v1";
const FIREWORKS_API_BASE = "https://api.fireworks.ai/inference/v1";
const DEFAULT_OLLAMA_HOST = "http://127.0.0.1:11434";
const DEFAULT_FIREWORKS_CLAWD_MODEL =
  "accounts/beetsbyj-d25663/models/clawd-glm-5-2#accounts/beetsbyj-d25663/deployments/k83cyti7";
const OPENROUTER_VARIANTS = new Set(["free", "extended", "nitro", "online", "thinking", "floor"]);

type RedpillSlot = {
  env: string;
  legacyEnv?: string | string[];
  defaultId?: string;
  alias?: string[];
  tee?: boolean;
  confidential?: boolean;
  uncensored?: boolean;
  modality?: ModelEntry["modality"];
  featured?: boolean;
  capabilities?: string[];
  reasoning?: boolean;
};

type OpenRouterEnvSlot = {
  env: string;
  defaultId: string;
  name?: string;
  provider?: string;
  inputPrice?: number;
  outputPrice?: number;
  contextWindow?: number;
  tier?: ModelEntry["tier"];
  modality?: ModelEntry["modality"];
  aliases?: string[];
  free?: boolean;
  supportsTools?: boolean;
  reasoning?: boolean;
  capabilities?: string[];
  holderOnly?: boolean;
};

const REDPILL_SLOTS: RedpillSlot[] = [
  { env: "REDPILL_MODEL", alias: ["private", "confidential", "redpill-default"], confidential: true, tee: true, featured: true },
  { env: "REDPILL_TEE_MODEL", alias: ["tee", "private-tee"], confidential: true, tee: true, featured: true },
  { env: "REDPILL_TEE_MODEL_UNCENSORED", alias: ["tee-uncensored"], confidential: true, tee: true, uncensored: true, featured: true },
  { env: "REDPILL_TEE_MODEL_VISION", alias: ["tee-vision"], confidential: true, tee: true, modality: "image", featured: true },
  { env: "REDPILL_MODEL1", legacyEnv: "REDPILLMODEL1", alias: ["redpill-1"], confidential: true },
  {
    env: "REDPILL_GLM_MODEL2",
    legacyEnv: ["REDPILL_MODEL2", "REDPILLMODEL2"],
    defaultId: "z-ai/glm-5.2",
    alias: ["redpill-2", "redpill-glm", "redpill-glm-5.2", "glm-5.2-tee", "tee-glm", "redpill-glm52"],
    confidential: true,
    tee: true,
    reasoning: true,
  },
  {
    env: "REDPILL_MODEL3",
    legacyEnv: "REDPILLMODEL3",
    defaultId: "phala/qwen3.6-35b-a3b-uncensored",
    alias: ["redpill-3", "redpill-qwen-uncensored", "tee-uncensored-qwen", "qwen-uncensored"],
    confidential: true,
    tee: true,
    uncensored: true,
    reasoning: true,
  },
  {
    env: "REDPILL_MODEL4",
    legacyEnv: "REDPILLMODEL4",
    defaultId: "qwen/qwen3.5-27b",
    alias: ["redpill-4", "redpill-qwen", "redpill-qwen-27b", "qwen-tee", "qwen-27b-tee"],
    confidential: true,
    tee: true,
    reasoning: true,
  },
  {
    env: "REDPILL_MODEL5",
    legacyEnv: "REDPILLMODEL5",
    defaultId: "deepseek/deepseek-v4-pro",
    alias: ["redpill-5", "redpill-deepseek-pro", "deepseek-v4-pro-tee", "tee-deepseek-pro"],
    confidential: true,
    tee: true,
    reasoning: true,
  },
  {
    env: "REDPILL_MODEL6",
    legacyEnv: "REDPILLMODEL6",
    defaultId: "deepseek/deepseek-v4-flash",
    alias: ["redpill-6", "redpill-deepseek-flash", "deepseek-v4-flash-tee", "tee-deepseek-flash"],
    confidential: true,
    tee: true,
    reasoning: true,
  },
  {
    env: "REDPILL_MODEL7",
    legacyEnv: "REDPILLMODEL7",
    defaultId: "google/gemma-4-31b-it",
    alias: ["redpill-7", "redpill-gemma", "redpill-gemma-31b", "gemma-4-tee"],
    confidential: true,
    tee: true,
  },
  {
    env: "REDPILL_MODEL8",
    legacyEnv: "REDPILLMODEL8",
    defaultId: "phala/gemma-4-26b-a4b-uncensored",
    alias: ["redpill-8", "redpill-gemma-uncensored", "gemma-uncensored", "tee-gemma-uncensored"],
    confidential: true,
    tee: true,
    uncensored: true,
  },
  {
    env: "REDPILL_MODEL9",
    legacyEnv: "REDPILLMODEL9",
    defaultId: "moonshotai/kimi-k2.6",
    alias: ["redpill-9", "redpill-kimi", "redpill-kimi-k2.6", "kimi-tee"],
    confidential: true,
    tee: true,
    reasoning: true,
  },
  { env: "REDPILL_MODEL10", legacyEnv: "REDPILLMODEL10", alias: ["redpill-10"], confidential: true },
];

const OPENROUTER_ENV_SLOTS: OpenRouterEnvSlot[] = [
  {
    env: "OPENROUTER_GEMINI_IMAGE",
    defaultId: "google/gemini-3.1-flash-image",
    name: "Gemini 3.1 Flash Image",
    provider: "google",
    inputPrice: 0.50,
    outputPrice: 4.00,
    contextWindow: 1_000_000,
    tier: "mid",
    modality: "image",
    aliases: ["gemini-image", "gemini-flash-image", "google-image", "openrouter-image"],
    capabilities: ["image_generation", "image_editing", "multimodal", "text"],
  },
  {
    env: "OPENROUTER_GEMINI_IMAGE2",
    defaultId: "google/gemini-3-pro-image",
    name: "Gemini 3 Pro Image",
    provider: "google",
    inputPrice: 1.25,
    outputPrice: 10.00,
    contextWindow: 1_000_000,
    tier: "premium",
    modality: "image",
    aliases: ["gemini-pro-image", "google-pro-image", "openrouter-pro-image"],
    reasoning: true,
    capabilities: ["image_generation", "image_editing", "multimodal", "text", "reasoning"],
  },
  {
    env: "OPENROUTER_COHERE",
    defaultId: "cohere/north-mini-code:free",
    name: "Cohere North Mini Code (free)",
    provider: "cohere",
    inputPrice: 0,
    outputPrice: 0,
    contextWindow: 131_000,
    tier: "budget",
    modality: "text",
    aliases: ["cohere", "north", "north-mini-code", "cohere-code"],
    free: true,
    supportsTools: true,
    reasoning: true,
    capabilities: ["code", "streaming_usage", "reasoning_tokens"],
  },
  { env: "OPENROUTER_NVIDIA_FREE", defaultId: "nvidia/nemotron-3-ultra-550b-a55b:free", aliases: ["nvidia-free", "nemotron-ultra-free"], free: true, holderOnly: false },
  { env: "OPENROUTER_POOLSIDE_FREE", defaultId: "poolside/laguna-m.1:free", aliases: ["poolside-free", "laguna-free"], free: true, reasoning: true, holderOnly: false, capabilities: ["streaming_usage", "reasoning_tokens"] },
  { env: "OPENROUTER_POOLSIDE_XS_FREE", defaultId: "poolside/laguna-xs.2:free", aliases: ["laguna-xs-free"], free: true, reasoning: true, holderOnly: false, capabilities: ["streaming_usage", "reasoning_tokens"] },
  { env: "OPENROUTER_NVIDIA_SUPER_FREE", defaultId: "nvidia/nemotron-3-super-120b-a12b:free", aliases: ["nvidia-super-free", "nemotron-super-free"], free: true, holderOnly: false },
  { env: "OPENROUTER_GPT_FREE", defaultId: "openai/gpt-oss-120b:free", aliases: ["gpt-free", "gpt-oss-free"], free: true, holderOnly: false },
  { env: "OPENROUTER_GEMMA_FREE", defaultId: "google/gemma-4-31b-it:free", aliases: ["gemma-free", "gemma-4-free"], free: true, reasoning: true, holderOnly: false, capabilities: ["streaming_usage", "reasoning_tokens"] },
  { env: "OPENROUTER_NEMOTRON_NANO_FREE", defaultId: "nvidia/nemotron-3-nano-30b-a3b:free", aliases: ["nvidia-nano-free", "nemotron-nano-free"], free: true, holderOnly: false },
  { env: "OPENROUTER_DEFAULT_FREE_MODEL", defaultId: "nvidia/llama-nemotron-rerank-vl-1b-v2:free", aliases: ["default-free"], free: true, holderOnly: false },
  { env: "OPENROUTER_FREE_MODEL1", defaultId: "nvidia/llama-nemotron-rerank-vl-1b-v2:free", free: true, holderOnly: false },
  { env: "OPENROUTER_FREE_MODEL2", defaultId: "nex-agi/nex-n2-pro:free", free: true, holderOnly: false },
  { env: "OPENROUTER_NVIDIA_FREE_MODEL", defaultId: "nvidia/nemotron-3.5-content-safety:free", free: true, holderOnly: false },
  { env: "OPENROUTER_NVIDIA_FREE_MODEL2", defaultId: "nvidia/nemotron-3-ultra-550b-a55b:free", free: true, holderOnly: false },
  { env: "OPENROUTER_NVIDIA_FREE_SAFE", defaultId: "nvidia/nemotron-3.5-content-safety:free", free: true, holderOnly: false },
  { env: "OPENROUTER_NVIDIA_FREEMODEL3", defaultId: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", free: true, reasoning: true, holderOnly: false },
  { env: "OPENROUTER_NEMO_ULTRA", defaultId: "nvidia/nemotron-3-ultra-550b-a55b:free", free: true, holderOnly: false },
  { env: "OPENROUTER_HERMES", defaultId: "nousresearch/hermes-3-llama-3.1-405b:free", free: true, holderOnly: false },
  { env: "OPENROUTER_FUSION", defaultId: "openrouter/fusion" },
  { env: "OPENROUTER_KIMI_MODEL", defaultId: "moonshotai/kimi-k2.7-code" },
  { env: "OPENROUTER_MOONSHOT", defaultId: "moonshotai/kimi-k2.7-code" },
  { env: "OPENROUTER_FABLE", defaultId: "anthropic/claude-fable-5" },
  { env: "OPENROUTER_FABLE_LATEST", defaultId: "~anthropic/claude-fable-latest" },
  { env: "OPENROUTER_SOURCEFUL", defaultId: "sourceful/riverflow-v2.5-pro" },
  { env: "OPENROUTER_SOURCEFUL_FAST", defaultId: "sourceful/riverflow-v2.5-fast" },
  { env: "OPENROUTER_RIVER_FLOW", defaultId: "sourceful/riverflow-v2.5-pro" },
  { env: "OPENROUTER_RIVER_FAST", defaultId: "sourceful/riverflow-v2.5-fast" },
  { env: "OPENROUTER_NVIDIA_MODEL", defaultId: "nvidia/nemotron-3-ultra-550b-a55b" },
  { env: "OPENROUTER_QWEN_MODEL", defaultId: "qwen/qwen3.7-plus" },
  { env: "OPENROUTER_QWEN_MAX", defaultId: "qwen/qwen3.7-max" },
  { env: "OPENROUTER_MINIMAX", defaultId: "minimax/minimax-m2" },
  { env: "OPENROUTER_CLAWD_DEFAULT_MODEL", defaultId: "anthropic/claude-opus-4.8-fast" },
  { env: "OPENROUTER_GROK_BUILD", defaultId: "x-ai/grok-build-0.1" },
  { env: "OPENROUTER_GOOGLE_GEM", defaultId: "google/gemini-embedding-2" },
  { env: "OPENROUTER_GEMINI_EMBEDDING", defaultId: "google/gemini-embedding-2" },
  { env: "OPENROUTER_GOOGLE_GEM_FLASH", defaultId: "google/gemini-3.5-flash" },
  { env: "OPENROUTER_GROKI_MAGINE_IMAGE", defaultId: "x-ai/grok-imagine-image-quality", modality: "image" },
  { env: "OPENROUTER_GROK_IMAGINE_IMAGE", defaultId: "x-ai/grok-imagine-image-quality", modality: "image" },
  { env: "OPENROUTER_GROK_IMAGINE_VIDEO", defaultId: "x-ai/grok-imagine-video", modality: "video" },
  { env: "OPENROUTER_GROK_VOICE", defaultId: "x-ai/grok-voice-tts-1.0", modality: "audio" },
  { env: "OPENROUTER_OPUS47", defaultId: "anthropic/claude-opus-4.7-fast" },
  { env: "OPENROUTER_OPUS", defaultId: "anthropic/claude-opus-4.8-fast" },
  { env: "OPENROUTER_GPT", defaultId: "openai/gpt-5.2" },
  { env: "OPENROUTER_CHATGPT_LATEST", defaultId: "openai/gpt-chat-latest" },
  { env: "OPENROUTER_GROK43", defaultId: "x-ai/grok-4.3" },
  { env: "OPENROUTER_GROK", defaultId: "x-ai/grok-4.1-fast" },
  { env: "OPENROUTER_GROK_CODE", defaultId: "x-ai/grok-code-fast-1" },
  { env: "OPENROUTER_MISTRAL", defaultId: "mistralai/mistral-medium-3-5" },
  { env: "OPENROUTER_MISTRAL_VOX", defaultId: "mistralai/voxtral-mini-transcribe", modality: "audio" },
  { env: "OPENROUTER_KIMILATEST", defaultId: "~moonshotai/kimi-latest" },
  { env: "OPENROUTER_GEMINILATEST", defaultId: "~google/gemini-pro-latest" },
  { env: "OPENROUTER_GPTLATEST", defaultId: "~openai/gpt-mini-latest" },
  { env: "OPENROUTER_HAIKU_LATEST", defaultId: "~anthropic/claude-haiku-latest" },
  { env: "OPENROUTER_GOOGLEFLASH_LATEST", defaultId: "~google/gemini-flash-latest" },
  { env: "OPENROUTER_MODEL1", defaultId: "minimax/minimax-m2.1" },
  { env: "OPENROUTER_MODEL2", defaultId: "google/gemini-3-flash-preview" },
  { env: "OPENROUTER_MODEL3", defaultId: "mistralai/mistral-small-creative" },
  { env: "OPENROUTER_MODEL4", defaultId: "black-forest-labs/flux.2-max", modality: "image" },
  { env: "OPENROUTER_MODEL5", defaultId: "nvidia/nemotron-3-nano-30b-a3b" },
  { env: "OPENROUTER_MODEL6", defaultId: "openai/gpt-5.2-chat" },
  { env: "OPENROUTER_DEVSTRAL", defaultId: "mistralai/devstral-2512" },
  { env: "OPENROUTER_CODEX", defaultId: "openai/gpt-5.1-codex-max" },
  { env: "OPENROUTER_CLAUDE", defaultId: "anthropic/claude-sonnet-4.5" },
  { env: "OPENROUTER_DEEP", defaultId: "deepseek/deepseek-v3.2" },
  { env: "OPENROUTER_DEEPSEEK", defaultId: "deepseek/deepseek-chat-v3.1" },
  { env: "OPENROUTER_GLM", defaultId: "z-ai/glm-5.2" },
  { env: "OPENROUTER_MICROSOFT_IMAGE", defaultId: "microsoft/mai-image-2.5", modality: "image" },
  { env: "OPENROUTER_STEPFUN", defaultId: "stepfun/step-3.7-flash" },
  { env: "OPENROUTER_PARA", defaultId: "nvidia/parakeet-tdt-0.6b-v3", modality: "audio" },
  { env: "OPENROUTER_QWEN_FLASH", defaultId: "qwen/qwen3-asr-flash-2026-02-10", modality: "audio" },
  { env: "OPENROUTER_OPENAI_TRANSCRIBE", defaultId: "openai/gpt-4o-mini-transcribe", modality: "audio" },
  { env: "OPENROUTER_GOOGLE_CHIRP", defaultId: "google/chirp-3", modality: "audio" },
  { env: "OPENROUTER_VOICE_TURBO", defaultId: "openai/whisper-large-v3-turbo", modality: "audio" },
  { env: "OPENROUTER_WHISPER_LARGE", defaultId: "openai/whisper-large-v3-turbo", modality: "audio" },
  { env: "OPENROUTER_IBM", defaultId: "ibm-granite/granite-4.1-8b" },
  { env: "OPENROUTER_KLING", defaultId: "kwaivgi/kling-v3.0-pro", modality: "video" },
  { env: "OPENROUTER_KLING_STANDARD", defaultId: "kwaivgi/kling-v3.0-std", modality: "video" },
];

function envFirst(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== "") return value;
  }
  return undefined;
}

function normalizeOllamaApiBase(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return `${DEFAULT_OLLAMA_HOST}/v1`;
  if (trimmed.endsWith("/v1")) return trimmed;
  if (trimmed.endsWith("/api")) return `${trimmed.slice(0, -4)}/v1`;
  return `${trimmed}/v1`;
}

export function isOllamaEnabled(): boolean {
  const raw = envFirst("ZKROUTER_OLLAMA_ENABLED", "CLAWDROUTER_OLLAMA_ENABLED", "OLLAMA_ENABLED");
  if (raw === undefined) return true;
  return !["0", "false", "no", "off"].includes(raw.trim().toLowerCase());
}

export function getOllamaApiBase(): string {
  return normalizeOllamaApiBase(
    envFirst(
      "ZKROUTER_OLLAMA_BASE_URL",
      "CLAWDROUTER_OLLAMA_BASE_URL",
      "OLLAMA_BASE_URL",
      "ZKROUTER_OLLAMA_HOST",
      "CLAWDROUTER_OLLAMA_HOST",
      "OLLAMA_HOST",
    ) ?? DEFAULT_OLLAMA_HOST,
  );
}

function titleCaseFromModel(id: string): string {
  const modelPart = id.split("/")[1] ?? id;
  return modelPart
    .split(/[-_.:]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function providerFromModelId(id: string): string {
  return id.replace(/^~/, "").split("/")[0] || "openrouter";
}

function inferTierFromId(id: string): ModelEntry["tier"] {
  const lower = id.toLowerCase();
  if (/(70b|72b|90b|120b|122b|235b|671b|pro|max|ultra|opus|kimi-k2.6|m2.5|35b|31b)/.test(lower)) {
    return "premium";
  }
  if (/(27b|30b|32b|flash|plus|medium|gemma-4-26b)/.test(lower)) {
    return "mid";
  }
  return "budget";
}

function inferModality(id: string, slot?: RedpillSlot): ModelEntry["modality"] {
  if (slot?.modality) return slot.modality;
  const lower = id.toLowerCase();
  if (/(vl|vision)/.test(lower)) return "image";
  return "text";
}

function inferContextWindow(id: string): number {
  const lower = id.toLowerCase();
  if (/(kimi|glm|minimax|gemma|qwen|deepseek)/.test(lower)) return 262_000;
  return 131_000;
}

function inferRedpillAttestationProvider(id: string): ModelEntry["attestationProvider"] {
  const lower = id.toLowerCase();
  if (lower.startsWith("phala/")) return "phala";
  if (/^(z-ai|moonshotai|minimax|xiaomi|qwen|google)\//.test(lower)) return "chutes";
  if (/^(deepseek|openai)\//.test(lower)) return "near-ai";
  return "redpill";
}

function inferRedpillCapabilities(id: string, slot?: RedpillSlot): string[] {
  const capabilities = new Set([
    "text",
    "tools",
    "streaming",
    "private_inference",
    "confidential_gpu",
    "tee_attestation",
    "request_signature",
  ]);
  for (const capability of slot?.capabilities ?? []) capabilities.add(capability);
  const lower = id.toLowerCase();
  if (/(vl|vision|gemma-4|qwen2\.5-vl)/.test(lower)) capabilities.add("multimodal");
  if (/uncensored/.test(lower)) capabilities.add("uncensored");
  if (/deepseek|kimi|glm|qwen|pro|reason/.test(lower)) capabilities.add("reasoning");
  return Array.from(capabilities);
}

function dedupeModels(models: ModelEntry[]): ModelEntry[] {
  const seen = new Set<string>();
  return models.filter((model) => {
    if (seen.has(model.id)) return false;
    seen.add(model.id);
    return true;
  });
}

function splitOpenRouterVariant(id: string): { base: string; variant: ModelEntry["variant"] } | null {
  const index = id.lastIndexOf(":");
  if (index <= 0 || index === id.length - 1) return null;
  const variant = id.slice(index + 1) as ModelEntry["variant"];
  if (!variant || !OPENROUTER_VARIANTS.has(variant)) return null;
  return { base: id.slice(0, index), variant };
}

function withVariantMetadata(base: ModelEntry, id: string, variant: NonNullable<ModelEntry["variant"]>): ModelEntry {
  const capabilities = new Set(base.capabilities ?? []);
  capabilities.add(`variant:${variant}`);
  if (variant === "online") capabilities.add("web_search");
  if (variant === "nitro") capabilities.add("provider_sort:throughput");
  if (variant === "floor") capabilities.add("provider_sort:price");
  if (variant === "thinking") capabilities.add("reasoning_tokens");
  return {
    ...base,
    id,
    name: `${base.name} (:${variant})`,
    free: variant === "free" ? true : base.free,
    inputPrice: variant === "free" ? 0 : base.inputPrice,
    outputPrice: variant === "free" ? 0 : base.outputPrice,
    tier: variant === "free" ? "budget" : base.tier,
    reasoning: variant === "thinking" ? true : base.reasoning,
    route: "openrouter",
    aliases: undefined,
    capabilities: Array.from(capabilities),
    source: "registry",
    variant,
  };
}

function buildRedpillModels(): ModelEntry[] {
  const apiKey = envFirst("REDPILL_API_KEY");
  if (!apiKey) return [];

  const dynamic: ModelEntry[] = [];
  const seen = new Set<string>();

  for (const slot of REDPILL_SLOTS) {
    const legacyKeys = Array.isArray(slot.legacyEnv)
      ? slot.legacyEnv
      : slot.legacyEnv
        ? [slot.legacyEnv]
        : [];
    const id = envFirst(slot.env, ...legacyKeys) ?? slot.defaultId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const reasoning = slot.reasoning ?? /deepseek|qwen|kimi|glm|minimax|reason|pro/i.test(id);
    const tee = slot.tee ?? true;
    dynamic.push({
      id,
      name: titleCaseFromModel(id),
      provider: "redpill",
      inputPrice: 0,
      outputPrice: 0,
      contextWindow: inferContextWindow(id),
      tier: inferTierFromId(id),
      modality: inferModality(id, slot),
      supportsTools: true,
      reasoning,
      aliases: slot.alias,
      enabled: true,
      route: "redpill",
      confidential: slot.confidential ?? true,
      gatewayProtected: true,
      tee,
      attestationProvider: inferRedpillAttestationProvider(id),
      teeVerifier: {
        network: "sepolia",
        proofStore: "0x83541AD3f380De2b28E0108d4Da934236342B02b",
      },
      uncensored: slot.uncensored ?? /uncensored/i.test(id),
      privateInference: true,
      supportsAttestation: true,
      supportsRequestSignature: true,
      directApi: true,
      capabilities: inferRedpillCapabilities(id, slot),
      source: "redpill",
    });
  }

  return dynamic;
}

function buildOllamaModels(): ModelEntry[] {
  if (!isOllamaEnabled()) return [];
  return OLLAMA_MODEL_REGISTRY;
}

function buildOpenRouterEnvModels(): ModelEntry[] {
  return OPENROUTER_ENV_SLOTS.map((slot) => {
    const id = envFirst(slot.env) ?? slot.defaultId;
    const staticEntry =
      STATIC_MODEL_REGISTRY.find((model) => model.id === id)
      ?? STATIC_MODEL_REGISTRY.find((model) => model.id === slot.defaultId);
    const free = slot.free ?? staticEntry?.free ?? id.endsWith(":free");
    return {
      id,
      name: slot.name ?? staticEntry?.name ?? titleCaseFromModel(id),
      provider: slot.provider ?? staticEntry?.provider ?? providerFromModelId(id),
      inputPrice: slot.inputPrice ?? staticEntry?.inputPrice ?? 0,
      outputPrice: slot.outputPrice ?? staticEntry?.outputPrice ?? 0,
      contextWindow: slot.contextWindow ?? staticEntry?.contextWindow ?? inferContextWindow(id),
      tier: slot.tier ?? staticEntry?.tier ?? inferTierFromId(id),
      modality: slot.modality ?? staticEntry?.modality ?? "text",
      aliases: slot.aliases ?? staticEntry?.aliases,
      free,
      supportsTools: slot.supportsTools ?? staticEntry?.supportsTools ?? false,
      reasoning: slot.reasoning ?? staticEntry?.reasoning ?? /reason|r1|opus|gemma|laguna|deepseek|kimi|glm/i.test(id),
      enabled: true,
      route: "openrouter",
      holderOnly: slot.holderOnly ?? true,
      capabilities: slot.capabilities ?? staticEntry?.capabilities ?? [],
      source: "registry",
    };
  });
}

function buildFireworksModels(): ModelEntry[] {
  const modelId =
    envFirst("FIREWORKS_CLAWD_MODEL", "CLAWD_FIREWORKS_MODEL")
    ?? DEFAULT_FIREWORKS_CLAWD_MODEL;

  return [
    {
      id: modelId,
      name: "Clawd GLM 5.2",
      provider: "fireworks",
      inputPrice: 0,
      outputPrice: 0,
      contextWindow: 256_000,
      tier: "mid",
      modality: "text",
      supportsTools: true,
      reasoning: true,
      aliases: ["clawd-glm", "clawd-glm-5-2", "glm52", "fireworks-clawd"],
      enabled: true,
      route: "fireworks",
      source: "fireworks",
    },
  ];
}

function buildOpenRouterPrivateModels(): ModelEntry[] {
  const raw = [
    envFirst("OPENROUTER_PRIVATE_MODEL"),
    ...Array.from({ length: 10 }, (_, index) => envFirst(`OPENROUTER_PRIVATE_MODEL${index + 1}`)),
    ...(envFirst("OPENROUTER_PRIVATE_MODELS") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  ].filter((value): value is string => !!value);
  const seen = new Set<string>();
  return raw
    .filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((id, index) => ({
      id,
      name: titleCaseFromModel(id),
      provider: providerFromModelId(id),
      inputPrice: 0,
      outputPrice: 0,
      contextWindow: inferContextWindow(id),
      tier: inferTierFromId(id),
      modality: inferModality(id),
      supportsTools: true,
      reasoning: /reason|thinking|r1|deepseek|qwen|kimi|glm|pro/i.test(id),
      aliases: index === 0 ? ["private-model", "openrouter-private"] : [`private-model-${index + 1}`],
      enabled: true,
      route: "openrouter",
      holderOnly: true,
      privateInference: true,
      directApi: false,
      capabilities: ["private_model", "model_fallbacks", "provider_routing"],
      source: "private",
      privateModel: true,
    }));
}

export function getModelRegistry(): ModelEntry[] {
  return dedupeModels([
    ...buildRedpillModels(),
    ...buildOllamaModels(),
    ...STATIC_MODEL_REGISTRY,
    ...buildOpenRouterEnvModels(),
    ...buildOpenRouterPrivateModels(),
    ...buildFireworksModels(),
  ]);
}

export function getRedpillApiBase(): string {
  return REDPILL_API_BASE;
}

export function getFireworksApiBase(): string {
  return FIREWORKS_API_BASE;
}

/** Build the pricing map the router uses for cost calculations. */
export function buildPricingMap(): Map<string, ModelPricing> {
  const out = new Map<string, ModelPricing>();
  for (const m of getModelRegistry()) {
    out.set(m.id, { inputPrice: m.inputPrice, outputPrice: m.outputPrice });
  }
  return out;
}

/** Resolve an alias (e.g. "sonnet") to a model id. */
export function resolveAlias(alias: string): string | null {
  const lower = alias.toLowerCase();
  const variant = splitOpenRouterVariant(alias);
  if (variant) {
    const baseResolved = resolveAlias(variant.base);
    if (baseResolved) return `${baseResolved}:${variant.variant}`;
  }
  for (const m of getModelRegistry()) {
    if (m.aliases?.includes(lower)) return m.id;
    if (m.id === alias || m.id.endsWith(`/${alias}`) || m.id === lower) return m.id;
  }
  return null;
}

/** Look up a model entry by id or alias. */
export function getModel(idOrAlias: string): ModelEntry | null {
  const resolved = resolveAlias(idOrAlias);
  const target = resolved ?? idOrAlias;
  const registry = getModelRegistry();
  const exact = registry.find((m) => m.id === target);
  if (exact) return exact;
  const variant = splitOpenRouterVariant(target);
  if (!variant) return null;
  const base = registry.find((m) => m.id === variant.base);
  return base ? withVariantMetadata(base, target, variant.variant as NonNullable<ModelEntry["variant"]>) : null;
}

/** Look up the context window for a model id. */
export function getContextWindow(idOrAlias: string): number | undefined {
  return getModel(idOrAlias)?.contextWindow;
}
