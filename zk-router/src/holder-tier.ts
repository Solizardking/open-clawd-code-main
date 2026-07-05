/**
 * zk-router — Holder Tier Type
 *
 * Minimal holder-tier alias used by the birth bot when reporting
 * what tier the sponsored key grants. zk-router does not gate by
 * tier itself (yet) — the type is here so the birth bot's wire
 * payload is well-typed and the receipt's `holderTier` field has
 * a constrained enum.
 */

export type HolderTier = 'WHALE' | 'DIAMOND' | 'HOLDER' | 'FREE';

export const DEFAULT_HOLDER_TIER: HolderTier = 'FREE';
