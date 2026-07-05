/**
 * zk-router — Smart Router Types
 *
 * Four classification tiers — REASONING is distinct from COMPLEX because
 * reasoning tasks need different models (o3, deepseek-reasoner) than general
 * complex tasks (gpt-4o, sonnet-4). Scoring uses weighted float dimensions
 * with sigmoid confidence calibration.
 *
 * Adapted from FreeRouter (MIT) — original by BlockRunAI/ClawRouter.
 */

export type Tier = "SIMPLE" | "MEDIUM" | "COMPLEX" | "REASONING";

export type ScoringResult = {
  /** Weighted float score (roughly [-0.3, 0.4]). */
  score: number;
  /** null = ambiguous, needs fallback to default tier. */
  tier: Tier | null;
  /** Sigmoid-calibrated confidence in [0, 1]. */
  confidence: number;
  /** Human-readable signals explaining the score. */
  signals: string[];
  /** 0-1 agentic task score for auto-switching to agentic tiers. */
  agenticScore?: number;
};

export type RoutingDecision = {
  /** Concrete model id to forward the request to. */
  model: string;
  /** Which tier the classifier selected. */
  tier: Tier;
  /** Confidence of the classification in [0, 1]. */
  confidence: number;
  /** How the tier was decided: "rules" (local) or "llm" (remote). */
  method: "rules" | "llm";
  /** Human-readable reasoning for the decision. */
  reasoning: string;
  /** Estimated USD cost for this request. */
  costEstimate: number;
  /** Cost if the most-expensive model had been used. */
  baselineCost: number;
  /** Fraction saved vs. baseline, in [0, 1]. */
  savings: number;
  /** Optional ZK receipt hash if a ZK stamp was minted for this decision. */
  zkReceiptRoot?: string;
  /** Optional ZK leaf index. */
  zkReceiptIndex?: number;
};

export type TierConfig = {
  primary: string;
  fallback: string[];
};

export type ScoringConfig = {
  tokenCountThresholds: { simple: number; complex: number };
  codeKeywords: string[];
  reasoningKeywords: string[];
  simpleKeywords: string[];
  technicalKeywords: string[];
  creativeKeywords: string[];
  imperativeVerbs: string[];
  constraintIndicators: string[];
  outputFormatKeywords: string[];
  referenceKeywords: string[];
  negationKeywords: string[];
  domainSpecificKeywords: string[];
  agenticTaskKeywords: string[];
  /** Per-dimension weights (should sum to ≈ 1.0). */
  dimensionWeights: Record<string, number>;
  tierBoundaries: {
    simpleMedium: number;
    mediumComplex: number;
    complexReasoning: number;
  };
  confidenceSteepness: number;
  confidenceThreshold: number;
};

export type ClassifierConfig = {
  llmModel: string;
  llmMaxTokens: number;
  llmTemperature: number;
  promptTruncationChars: number;
  cacheTtlMs: number;
};

export type OverridesConfig = {
  maxTokensForceComplex: number;
  structuredOutputMinTier: Tier;
  ambiguousDefaultTier: Tier;
  agenticMode?: boolean;
};

export type RoutingConfig = {
  version: string;
  classifier: ClassifierConfig;
  scoring: ScoringConfig;
  tiers: Record<Tier, TierConfig>;
  agenticTiers?: Record<Tier, TierConfig>;
  overrides: OverridesConfig;
};

// ── Mode-override aliases ────────────────────────────────────────────

export type ModeTier = Tier | "EXPLICIT";

export type ModeOverride = {
  tier: Tier;
  /** Alias the user typed, e.g. "max", "simple", "[complex]". */
  alias: string;
  /** The prompt with the override stripped. */
  cleanedPrompt: string;
};
