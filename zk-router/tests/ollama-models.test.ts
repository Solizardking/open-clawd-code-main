import assert from "node:assert/strict";
import test from "node:test";
import { getModel, getModelRegistry, getOllamaApiBase } from "../src/models.ts";

const EXPECTED_OLLAMA_MODELS = [
  "8bit/solana-trading-factory:8b-lora-20260620",
  "8bit/solana-trading-factory:latest",
  "8bit/solana-trading-factory:preview",
  "8bit/solana-clawd-core-ai:1.5b-merged-20260620",
  "8bit/solana-clawd-core-ai:latest",
  "8bit/solana-clawd-core-ai:preview",
  "8bit/solana-clawd:preview",
  "8bit/DeepSolana:latest",
  "hermes3:8b",
  "qwen2.5:1.5b",
  "nemotron3:33b",
] as const;

test("local Ollama Solana models are registered", () => {
  const previous = process.env.ZKROUTER_OLLAMA_ENABLED;
  delete process.env.ZKROUTER_OLLAMA_ENABLED;
  try {
    const ollamaModels = getModelRegistry().filter((model) => model.route === "ollama");
    assert.equal(ollamaModels.length, EXPECTED_OLLAMA_MODELS.length);
    for (const id of EXPECTED_OLLAMA_MODELS) {
      const model = getModel(id);
      assert.ok(model, `${id} should be registered`);
      assert.equal(model.route, "ollama");
      assert.equal(model.provider, "ollama");
      assert.equal(model.inputPrice, 0);
      assert.equal(model.outputPrice, 0);
      assert.equal(model.free, true);
    }
  } finally {
    if (previous === undefined) {
      delete process.env.ZKROUTER_OLLAMA_ENABLED;
    } else {
      process.env.ZKROUTER_OLLAMA_ENABLED = previous;
    }
  }
});

test("Ollama aliases resolve to concrete local models", () => {
  assert.equal(getModel("deepsolana")?.id, "8bit/DeepSolana:latest");
  assert.equal(getModel("trading-factory")?.id, "8bit/solana-trading-factory:latest");
  assert.equal(getModel("clawd-core")?.id, "8bit/solana-clawd-core-ai:latest");
  assert.equal(getModel("nemotron3")?.id, "nemotron3:33b");
});

test("Ollama host env is normalized to an OpenAI-compatible v1 base URL", () => {
  const previousHost = process.env.ZKROUTER_OLLAMA_HOST;
  const previousBase = process.env.ZKROUTER_OLLAMA_BASE_URL;
  delete process.env.ZKROUTER_OLLAMA_BASE_URL;
  process.env.ZKROUTER_OLLAMA_HOST = "http://127.0.0.1:11434";
  try {
    assert.equal(getOllamaApiBase(), "http://127.0.0.1:11434/v1");
    process.env.ZKROUTER_OLLAMA_HOST = "https://mesh.example/v1";
    assert.equal(getOllamaApiBase(), "https://mesh.example/v1");
  } finally {
    if (previousHost === undefined) {
      delete process.env.ZKROUTER_OLLAMA_HOST;
    } else {
      process.env.ZKROUTER_OLLAMA_HOST = previousHost;
    }
    if (previousBase === undefined) {
      delete process.env.ZKROUTER_OLLAMA_BASE_URL;
    } else {
      process.env.ZKROUTER_OLLAMA_BASE_URL = previousBase;
    }
  }
});
