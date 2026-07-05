/**
 * ClawdRouter — ZK Relay Snapshot Builder
 *
 * Aggregates all ZK primitive state (nullifiers, compressed buckets,
 * attestations) into a single public snapshot for the relay. Shows
 * the cost-savings math from zkcompression.com/mcp so the operator
 * can see how much rent the router is saving by using compressed
 * primitives instead of regular PDAs.
 */

import { COMPRESSED_PDA_LAMPORTS, PDA_LAMPORTS, type ZkRelaySnapshot } from './types.js';
import type { NullifierSet } from './nullifier.js';
import type { CompressedStateRegistry } from './compressed.js';
import type { HolderAttestation } from './types.js';

export interface ZkRelayInput {
  enabled: boolean;
  nullifiers: NullifierSet;
  compressedState: CompressedStateRegistry;
  /** Active (non-expired) attestations. */
  attestations: HolderAttestation[];
  /** Per-primitive capability flags (always on if the data is non-null). */
  capabilities?: Partial<ZkRelaySnapshot['capabilities']>;
}

/**
 * Build a public ZK relay snapshot.
 */
export function buildZkRelaySnapshot(input: ZkRelayInput): ZkRelaySnapshot {
  const byScope = input.nullifiers.countByScope();
  const costLamports = input.nullifiers.estimatedCostLamports();
  const buckets = input.compressedState.list().map(b => ({
    id: b.id,
    depth: b.depth,
    leafCount: b.leafCount,
    root: b.root,
  }));

  // Active = not expired
  const now = Date.now();
  const active = input.attestations.filter(a => a && a.expiresAt > now);
  const byTier: Record<string, number> = {};
  for (const a of active) {
    byTier[a.tier] = (byTier[a.tier] ?? 0) + 1;
  }

  // 1000-entry cost comparison (from zkcompression.com/mcp)
  const thousandEntries = {
    pda: 1000 * PDA_LAMPORTS,
    compressedPda: 1000 * COMPRESSED_PDA_LAMPORTS,
    savingsRatio: 1 - COMPRESSED_PDA_LAMPORTS / PDA_LAMPORTS,
  };

  return {
    enabled: input.enabled,
    nullifiers: {
      count: input.nullifiers.count(),
      byScope,
      estimatedCostLamports: costLamports,
    },
    compressedState: { buckets },
    attestations: {
      active: active.length,
      byTier,
    },
    capabilities: {
      nullifiers: input.capabilities?.nullifiers ?? true,
      proofs: input.capabilities?.proofs ?? true,
      compressedState: input.capabilities?.compressedState ?? true,
      attestations: input.capabilities?.attestations ?? true,
    },
    economics: {
      perEntry: {
        pda: PDA_LAMPORTS,
        compressedPda: COMPRESSED_PDA_LAMPORTS,
      },
      thousandEntries,
    },
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Build a tiny emoji-rich human-readable summary of the snapshot.
 * Used by the /zk slash command.
 */
export function formatZkSnapshot(snap: ZkRelaySnapshot): string {
  const lines: string[] = [''];
  lines.push('  🔐 ZK Primitives Snapshot');
  lines.push('  ═══════════════════════════════════════════════════════');
  lines.push('');
  lines.push(`  Status:        ${snap.enabled ? '✓ enabled' : '✗ disabled'}`);
  lines.push(`  Generated:     ${snap.generatedAt}`);
  lines.push('');

  lines.push('  Nullifiers');
  lines.push(`    Count:       ${snap.nullifiers.count}`);
  const scopes = Object.entries(snap.nullifiers.byScope);
  if (scopes.length === 0) {
    lines.push('    Scopes:      (none)');
  } else {
    lines.push('    Scopes:');
    for (const [scope, n] of scopes) {
      lines.push(`      ${scope.padEnd(28)} ${n}`);
    }
  }
  lines.push(`    Est. cost:   ${snap.nullifiers.estimatedCostLamports.ifPda.toLocaleString()} lamports (PDA)`);
  lines.push(`                  ${snap.nullifiers.estimatedCostLamports.ifCompressedPda.toLocaleString()} lamports (Compressed PDA)`);
  lines.push('');

  lines.push('  Compressed State');
  if (snap.compressedState.buckets.length === 0) {
    lines.push('    Buckets:     (none)');
  } else {
    for (const b of snap.compressedState.buckets) {
      lines.push(`    ${b.id.padEnd(28)} depth=${b.depth}  leaves=${b.leafCount}`);
      lines.push(`      root: ${b.root.slice(0, 18)}…`);
    }
  }
  lines.push('');

  lines.push('  Attestations');
  lines.push(`    Active:      ${snap.attestations.active}`);
  const tierEntries = Object.entries(snap.attestations.byTier);
  if (tierEntries.length === 0) {
    lines.push('    Tiers:       (none)');
  } else {
    for (const [tier, n] of tierEntries) {
      lines.push(`      ${tier.padEnd(8)} ${n}`);
    }
  }
  lines.push('');

  lines.push('  Economics (1,000 entries)');
  lines.push(`    PDA:             ${snap.economics.thousandEntries.pda.toLocaleString()} lamports`);
  lines.push(`    Compressed PDA:  ${snap.economics.thousandEntries.compressedPda.toLocaleString()} lamports`);
  lines.push(`    Savings:         ${(snap.economics.thousandEntries.savingsRatio * 100).toFixed(1)}%`);
  lines.push('');

  lines.push('  Capabilities');
  for (const [k, v] of Object.entries(snap.capabilities)) {
    lines.push(`    ${k.padEnd(18)} ${v ? '✓' : '✗'}`);
  }
  lines.push('');

  return lines.join('\n');
}
