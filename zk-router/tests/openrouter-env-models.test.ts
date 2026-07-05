import assert from "node:assert/strict";
import test from "node:test";
import { getModel, resolveAlias } from "../src/models.ts";

const REQUESTED_OPENROUTER_MODELS = [
  "openai/gpt-oss-120b:free",
  "google/gemma-4-31b-it:free",
  "poolside/laguna-m.1:free",
  "poolside/laguna-xs.2:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "nvidia/nemotron-3-super-120b-a12b:free",
  "nvidia/nemotron-3-nano-30b-a3b:free",
  "nvidia/llama-nemotron-rerank-vl-1b-v2:free",
  "openrouter/fusion",
  "moonshotai/kimi-k2.7-code",
  "anthropic/claude-fable-5",
  "nex-agi/nex-n2-pro:free",
  "sourceful/riverflow-v2.5-pro",
  "sourceful/riverflow-v2.5-fast",
  "nvidia/nemotron-3.5-content-safety:free",
  "nvidia/nemotron-3-ultra-550b-a55b",
  "qwen/qwen3.7-plus",
  "minimax/minimax-m3",
  "anthropic/claude-opus-4.8-fast",
  "x-ai/grok-build-0.1",
  "google/gemini-embedding-2",
  "google/gemini-3.5-flash",
  "x-ai/grok-imagine-image-quality",
  "x-ai/grok-imagine-video",
  "x-ai/grok-voice-tts-1.0",
  "anthropic/claude-opus-4.7-fast",
  "openai/gpt-chat-latest",
  "x-ai/grok-4.3",
  "mistralai/mistral-medium-3-5",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
  "nousresearch/hermes-3-llama-3.1-405b:free",
  "~moonshotai/kimi-latest",
  "~google/gemini-pro-latest",
  "~openai/gpt-mini-latest",
  "~anthropic/claude-haiku-latest",
  "~google/gemini-flash-latest",
  "minimax/minimax-m2.1",
  "google/gemini-3-flash-preview",
  "mistralai/mistral-small-creative",
  "black-forest-labs/flux.2-max",
  "nvidia/nemotron-3-nano-30b-a3b",
  "openai/gpt-5.2-chat",
  "openai/gpt-5.2",
  "mistralai/devstral-2512",
  "openai/gpt-5.1-codex-max",
  "anthropic/claude-opus-4.5",
  "minimax/minimax-m2",
  "anthropic/claude-sonnet-4.5",
  "x-ai/grok-code-fast-1",
  "deepseek/deepseek-v3.2",
  "x-ai/grok-4.1-fast",
  "deepseek/deepseek-chat-v3.1",
  "z-ai/glm-5.2",
  "microsoft/mai-image-2.5",
  "stepfun/step-3.7-flash",
  "nvidia/parakeet-tdt-0.6b-v3",
  "qwen/qwen3.7-max",
  "mistralai/voxtral-mini-transcribe",
  "qwen/qwen3-asr-flash-2026-02-10",
  "openai/gpt-4o-mini-transcribe",
  "google/chirp-3",
  "openai/whisper-large-v3-turbo",
  "ibm-granite/granite-4.1-8b",
  "kwaivgi/kling-v3.0-pro",
  "kwaivgi/kling-v3.0-std",
] as const;

test("OpenRouter env-backed model slots are registered as holder-only OpenRouter models", () => {
  const flashImage = getModel("google/gemini-3.1-flash-image");
  assert.ok(flashImage);
  assert.equal(flashImage.route, "openrouter");
  assert.equal(flashImage.holderOnly, true);
  assert.equal(flashImage.modality, "image");
  assert.ok(flashImage.capabilities?.includes("image_generation"));
  assert.ok(flashImage.capabilities?.includes("image_editing"));
  assert.ok(flashImage.capabilities?.includes("multimodal"));

  const proImage = getModel("gemini-pro-image");
  assert.ok(proImage);
  assert.equal(proImage.id, "google/gemini-3-pro-image");
  assert.equal(proImage.holderOnly, true);
  assert.equal(proImage.modality, "image");
  assert.equal(proImage.reasoning, true);

  const cohere = getModel("cohere");
  assert.ok(cohere);
  assert.equal(cohere.id, "cohere/north-mini-code:free");
  assert.equal(cohere.free, true);
  assert.equal(cohere.reasoning, true);
  assert.equal(cohere.holderOnly, true);
  assert.ok(cohere.capabilities?.includes("streaming_usage"));
  assert.ok(cohere.capabilities?.includes("reasoning_tokens"));
});

test("OpenRouter env-backed model slots can be overridden by env", () => {
  const previous = process.env.OPENROUTER_COHERE;
  process.env.OPENROUTER_COHERE = "cohere/custom-north:free";
  try {
    assert.equal(resolveAlias("north-mini-code"), "cohere/custom-north:free");
    assert.equal(getModel("cohere")?.id, "cohere/custom-north:free");
  } finally {
    if (previous === undefined) {
      delete process.env.OPENROUTER_COHERE;
    } else {
      process.env.OPENROUTER_COHERE = previous;
    }
  }
});

test("requested OpenRouter model list is registered", () => {
  for (const id of REQUESTED_OPENROUTER_MODELS) {
    const model = getModel(id);
    assert.ok(model, `${id} should be registered`);
  }
});

test("new free OpenRouter env slots can be overridden by env", () => {
  const previous = process.env.OPENROUTER_GEMMA_FREE;
  process.env.OPENROUTER_GEMMA_FREE = "google/custom-gemma-free:free";
  try {
    const model = getModel("google/custom-gemma-free:free");
    assert.ok(model);
    assert.equal(model.free, true);
    assert.equal(model.route, "openrouter");
    assert.equal(model.holderOnly, false);
  } finally {
    if (previous === undefined) {
      delete process.env.OPENROUTER_GEMMA_FREE;
    } else {
      process.env.OPENROUTER_GEMMA_FREE = previous;
    }
  }
});

test("OpenRouter virtual variants resolve against base models and aliases", () => {
  const nitro = getModel("sonnet:nitro");
  assert.ok(nitro);
  assert.equal(nitro.id, "anthropic/claude-sonnet-4.5:nitro");
  assert.equal(nitro.variant, "nitro");
  assert.ok(nitro.capabilities?.includes("variant:nitro"));
  assert.ok(nitro.capabilities?.includes("provider_sort:throughput"));

  const thinking = getModel("deepseek/deepseek-v3.2:thinking");
  assert.ok(thinking);
  assert.equal(thinking.reasoning, true);
  assert.equal(thinking.variant, "thinking");

  const free = getModel("openai/gpt-5.2:free");
  assert.ok(free);
  assert.equal(free.free, true);
  assert.equal(free.inputPrice, 0);
  assert.equal(free.outputPrice, 0);
});

test("OpenRouter private model env slots are registered as holder-gated private models", () => {
  const previousSingle = process.env.OPENROUTER_PRIVATE_MODEL;
  const previousMany = process.env.OPENROUTER_PRIVATE_MODELS;
  process.env.OPENROUTER_PRIVATE_MODEL = "acme/private-one";
  process.env.OPENROUTER_PRIVATE_MODELS = "acme/private-two, acme/private-three";
  try {
    const privateOne = getModel("private-model");
    assert.ok(privateOne);
    assert.equal(privateOne.id, "acme/private-one");
    assert.equal(privateOne.route, "openrouter");
    assert.equal(privateOne.holderOnly, true);
    assert.equal(privateOne.privateModel, true);
    assert.equal(privateOne.source, "private");

    const privateThree = getModel("acme/private-three");
    assert.ok(privateThree);
    assert.equal(privateThree.privateModel, true);
  } finally {
    if (previousSingle === undefined) {
      delete process.env.OPENROUTER_PRIVATE_MODEL;
    } else {
      process.env.OPENROUTER_PRIVATE_MODEL = previousSingle;
    }
    if (previousMany === undefined) {
      delete process.env.OPENROUTER_PRIVATE_MODELS;
    } else {
      process.env.OPENROUTER_PRIVATE_MODELS = previousMany;
    }
  }
});
