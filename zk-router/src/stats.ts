/**
 * zk-router — Request Stats
 *
 * In-memory stats counter exposed at `GET /stats`. Tracks:
 *  - Total requests, errors, ZK-stamped requests
 *  - Per-tier and per-model breakdown
 *  - Cost + savings (vs. Claude Opus baseline)
 *  - First request timestamp
 *
 * Not persisted — resets on restart. Wire this to a logger if you
 * need long-term retention.
 */

import type { Tier } from "./router/types.js";

export interface RouterStats {
  started: string;
  requests: number;
  errors: number;
  timeouts: number;
  zkStamped: number;
  byTier: Record<Tier, number>;
  byModel: Record<string, number>;
  totalCostUsd: number;
  baselineCostUsd: number;
  totalSavedUsd: number;
}

export function createStats(): RouterStats {
  return {
    started: new Date().toISOString(),
    requests: 0,
    errors: 0,
    timeouts: 0,
    zkStamped: 0,
    byTier: { SIMPLE: 0, MEDIUM: 0, COMPLEX: 0, REASONING: 0 },
    byModel: {},
    totalCostUsd: 0,
    baselineCostUsd: 0,
    totalSavedUsd: 0,
  };
}

export function recordRouting(stats: RouterStats, decision: { tier: Tier; model: string; costEstimate: number; baselineCost: number; savings: number }): void {
  stats.requests++;
  stats.byTier[decision.tier] = (stats.byTier[decision.tier] ?? 0) + 1;
  stats.byModel[decision.model] = (stats.byModel[decision.model] ?? 0) + 1;
  stats.totalCostUsd += decision.costEstimate;
  stats.baselineCostUsd += decision.baselineCost;
  stats.totalSavedUsd += Math.max(0, decision.baselineCost - decision.costEstimate);
}

export function recordError(stats: RouterStats, opts: { timeout?: boolean } = {}): void {
  stats.errors++;
  if (opts.timeout) stats.timeouts++;
}

export function recordZkStamp(stats: RouterStats): void {
  stats.zkStamped++;
}

export function statsSummary(stats: RouterStats): {
  uptimeSec: number;
  requests: number;
  errors: number;
  totalSavedUsd: number;
  savingsRatio: number;
  byTier: Record<Tier, number>;
} {
  const uptimeSec = Math.round((Date.now() - new Date(stats.started).getTime()) / 1000);
  const savingsRatio = stats.baselineCostUsd > 0
    ? stats.totalSavedUsd / stats.baselineCostUsd
    : 0;
  return {
    uptimeSec,
    requests: stats.requests,
    errors: stats.errors,
    totalSavedUsd: stats.totalSavedUsd,
    savingsRatio,
    byTier: stats.byTier,
  };
}
