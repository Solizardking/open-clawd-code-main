/**
 * zk-router — Default Routing Config
 *
 * Tier-to-model mapping + 14-dimension scoring config. Adapted from
 * FreeRouter (MIT) with the model registry from `src/models.ts`.
 *
 * Edit the `tiers` section to match your own provider keys. External
 * `zkrouter.config.json` can override `tiers`, `agenticTiers`, and
 * `tierBoundaries` without recompiling.
 */

import type { RoutingConfig, Tier } from "./types.js";

export const DEFAULT_ROUTING_CONFIG: RoutingConfig = {
  version: "3.0-zkrouter",

  classifier: {
    llmModel: "google/gemini-2.5-flash",
    llmMaxTokens: 10,
    llmTemperature: 0,
    promptTruncationChars: 500,
    cacheTtlMs: 3_600_000,
  },

  scoring: {
    tokenCountThresholds: { simple: 5, complex: 40 },

    // ─── Multilingual keyword lists ────────────────────────────
    codeKeywords: [
      "function", "class", "import", "def", "select", "async", "await",
      "const", "let", "var", "return", "```",
      "函数", "类", "导入", "定义", "查询", "异步", "等待", "常量", "变量", "返回",
      "関数", "クラス", "インポート", "非同期", "定数", "変数",
    ],
    reasoningKeywords: [
      "prove", "theorem", "derive", "step by step", "chain of thought",
      "formally", "mathematical", "proof", "logically",
      "证明", "定理", "推导", "逐步", "思维链", "形式化", "数学", "逻辑",
    ],
    simpleKeywords: [
      "what is", "define", "translate", "hello", "yes or no", "capital of",
      "how old", "who is", "when was",
      "什么是", "定义", "翻译", "你好", "是否", "首都", "多大", "谁是", "何时",
    ],
    technicalKeywords: [
      "algorithm", "optimize", "architecture", "distributed", "kubernetes",
      "microservice", "database", "infrastructure",
      "算法", "优化", "架构", "分布式", "微服务", "数据库", "基础设施",
    ],
    creativeKeywords: [
      "story", "poem", "compose", "brainstorm", "creative", "imagine", "write a",
      "故事", "诗", "创作", "头脑风暴", "创意", "想象", "写一个",
    ],
    imperativeVerbs: [
      "build", "create", "implement", "design", "develop", "construct",
      "generate", "deploy", "configure", "set up",
      "构建", "创建", "实现", "设计", "开发", "生成", "部署", "配置", "设置",
    ],
    constraintIndicators: [
      "under", "at most", "at least", "within", "no more than", "o(",
      "maximum", "minimum", "limit", "budget",
      "不超过", "至少", "最多", "在内", "最大", "最小", "限制", "预算",
    ],
    outputFormatKeywords: [
      "json", "yaml", "xml", "table", "csv", "markdown", "schema",
      "format as", "structured",
    ],
    referenceKeywords: [
      "above", "below", "previous", "following", "the docs", "the api",
      "the code", "earlier", "attached",
    ],
    negationKeywords: [
      "don't", "do not", "avoid", "never", "without", "except", "exclude", "no longer",
    ],
    domainSpecificKeywords: [
      "quantum", "fpga", "vlsi", "risc-v", "asic", "photonics", "genomics",
      "proteomics", "topological", "homomorphic", "zero-knowledge", "lattice-based",
      "量子", "光子学", "基因组学", "蛋白质组学", "拓扑", "同态", "零知识", "格密码",
    ],
    agenticTaskKeywords: [
      "read file", "look at", "check the", "open the",
      "edit", "modify", "update the", "change the", "write to", "create file",
      "execute", "deploy", "install", "npm", "pip", "compile",
      "after that", "and also", "once done", "step 1", "step 2",
      "fix", "debug", "until it works", "keep trying", "iterate",
      "make sure", "verify", "confirm",
    ],

    // Per-dimension weights (sum ≈ 1.0)
    dimensionWeights: {
      tokenCount: 0.04,
      codePresence: 0.12,
      reasoningMarkers: 0.25,
      technicalTerms: 0.18,
      creativeMarkers: 0.05,
      simpleIndicators: 0.10,
      multiStepPatterns: 0.12,
      questionComplexity: 0.05,
      imperativeVerbs: 0.06,
      constraintCount: 0.04,
      outputFormat: 0.03,
      referenceComplexity: 0.02,
      negationComplexity: 0.01,
      domainSpecificity: 0.12,
      agenticTask: 0.04,
    },

    tierBoundaries: {
      simpleMedium: 0.0,
      mediumComplex: 0.03,
      complexReasoning: 0.15,
    },

    confidenceSteepness: 8,
    confidenceThreshold: 0.50,
  },

  // ─── Tier → Model Mapping (default) ────────────────────────────
  tiers: {
    SIMPLE:    { primary: "google/gemini-2.5-flash",   fallback: ["deepseek/deepseek-chat", "openai/gpt-oss-120b:free"] },
    MEDIUM:    { primary: "deepseek/deepseek-chat",     fallback: ["anthropic/claude-haiku-4.5", "openai/gpt-4o-mini"] },
    COMPLEX:   { primary: "anthropic/claude-sonnet-4.5",fallback: ["openai/gpt-4o-mini", "google/gemini-2.5-pro"] },
    REASONING: { primary: "openai/o3",                 fallback: ["anthropic/claude-opus-4.5", "google/gemini-2.5-pro"] },
  },

  // Agentic tier configs — models good at multi-step autonomous tasks
  agenticTiers: {
    SIMPLE:    { primary: "anthropic/claude-haiku-4.5", fallback: ["google/gemini-2.5-flash"] },
    MEDIUM:    { primary: "moonshotai/kimi-k2.5-instruct", fallback: ["deepseek/deepseek-chat", "anthropic/claude-haiku-4.5"] },
    COMPLEX:   { primary: "anthropic/claude-sonnet-4.5",fallback: ["moonshotai/kimi-k2.5-instruct", "openai/gpt-4o-mini"] },
    REASONING: { primary: "openai/o3",                 fallback: ["anthropic/claude-opus-4.5", "google/gemini-2.5-pro"] },
  },

  overrides: {
    maxTokensForceComplex: 100_000,
    structuredOutputMinTier: "MEDIUM",
    ambiguousDefaultTier: "MEDIUM",
    agenticMode: false,
  },
};

/** Get the effective routing config, merging external config overrides. */
export function getRoutingConfig(): RoutingConfig {
  // External config (loaded lazily) is read directly by the server.
  // The orchestrator falls back to DEFAULT_ROUTING_CONFIG if no
  // external overrides are present.
  return { ...DEFAULT_ROUTING_CONFIG };
}

export const TIER_LIST: Tier[] = ["SIMPLE", "MEDIUM", "COMPLEX", "REASONING"];
