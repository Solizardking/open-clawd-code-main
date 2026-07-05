/**
 * ClawdRouter — ZK Primitives
 *
 * Public entrypoint for the four zkcompression.com primitives:
 *
 *   1. Nullifiers       — replay/double-spend protection
 *   2. Proofs           — Groth16 envelope + commitment helpers
 *   3. Compressed State — Merkle-tree rent-free state buckets
 *   4. Attestations     — ZK-ID style holder-tier credentials
 *
 * All primitives are dependency-free (Node crypto only) and integrate
 * with the rest of the router via:
 *
 *   • x402 payment → NullifierSet (replay protection on nonces)
 *   • $CLAWD gate   → mintAttestation / verifyAttestation
 *   • proxy server  → /v1/relay/zk endpoint
 *   • relay agg     → ZkRelaySnapshot
 *   • CLI           → /zk slash command
 *
 * Reference: https://www.zkcompression.com/mcp
 */

export * from './types.js';
export * from './nullifier.js';
export * from './proof.js';
export * from './compressed.js';
export * from './attestation.js';
export * from './relay.js';
export * from './light.js';

import {
  NullifierSet,
  deriveNullifier,
  generateNullifier,
  derivePrivateNullifier,
  signEd25519Like,
} from './nullifier.js';
import { CompressedStateRegistry, BUCKET_CALL_RECEIPTS, BUCKET_PAYMENT_NULLIFIERS, BUCKET_SESSION_LIMITS, BUCKET_TIER_ATTESTATIONS } from './compressed.js';
import { commitProof, verifyProof, commitPublicInputs } from './proof.js';
import { mintAttestation, verifyAttestation, verifyAttestationAsync, tierAttestationNullifier, tierPublicInputs, quickTierChallenge, getTierVerifyingKey } from './attestation.js';
import { buildZkRelaySnapshot, formatZkSnapshot } from './relay.js';
import type { ZkConfig, HolderAttestation, NullifierRecord, ZkRelaySnapshot, Nullifier } from './types.js';
import { DEFAULT_ZK_CONFIG, PDA_LAMPORTS, COMPRESSED_PDA_LAMPORTS } from './types.js';

// ── ZK Service (lifecycle container) ──────────────────────────────────

export interface ZkServiceOptions extends Partial<ZkConfig> {}

/**
 * One-stop container that the proxy server owns. Wraps the
 * NullifierSet + CompressedStateRegistry + active attestations
 * together so callers don't have to thread them around.
 */
export class ZkService {
  readonly config: ZkConfig;
  readonly nullifiers: NullifierSet;
  readonly compressedState: CompressedStateRegistry;
  readonly attestations: Map<Nullifier, HolderAttestation> = new Map();
  private initialized = false;

  constructor(opts: ZkServiceOptions = {}) {
    this.config = { ...DEFAULT_ZK_CONFIG, ...opts };
    this.nullifiers = new NullifierSet({ storageDir: this.config.storageDir });
    this.compressedState = new CompressedStateRegistry();
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (!this.config.enabled) {
      this.initialized = true;
      return;
    }
    await this.nullifiers.load();
    // Pre-create the well-known buckets so the relay shows them
    this.compressedState.getOrCreate(BUCKET_SESSION_LIMITS, this.config.treeDepth);
    this.compressedState.getOrCreate(BUCKET_CALL_RECEIPTS, this.config.treeDepth);
    this.compressedState.getOrCreate(BUCKET_PAYMENT_NULLIFIERS, this.config.treeDepth);
    this.compressedState.getOrCreate(BUCKET_TIER_ATTESTATIONS, this.config.treeDepth);
    this.initialized = true;
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Stamp an LLM call into the call-receipts bucket. Returns the
   * new Merkle root.
   */
  recordCall(receipt: Record<string, unknown>): { index: number; root: string } {
    const bucket = this.compressedState.getOrCreate(BUCKET_CALL_RECEIPTS, this.config.treeDepth);
    const { index, root } = bucket.append(receipt);
    return { index, root };
  }

  /**
   * Track a payment-nullifier in both the append-only set and the
   * compressed bucket. Returns the spend record (if it wasn't a
   * replay) or the original record (if it was).
   */
  async trackPaymentNullifier(input: {
    nonce: string;
    sender: string;
    amount: string;
    reference?: string;
  }): Promise<{ ok: boolean; nullifier: Nullifier; record: NullifierRecord }> {
    const result = await this.nullifiers.deriveAndSpend(
      'x402:payment',
      {
        nonce: input.nonce,
        sender: input.sender,
        amount: input.amount,
      },
      {
        reference: input.reference,
        originator: input.sender,
        meta: { amount: input.amount },
      },
    );
    if (result.ok) {
      // Mirror into the compressed bucket for inclusion-proof mode
      const bucket = this.compressedState.getOrCreate(BUCKET_PAYMENT_NULLIFIERS, this.config.treeDepth);
      bucket.append({ nullifier: result.nullifier, nonce: input.nonce, sender: input.sender });
    }
    return result;
  }

  /**
   * Track a tier-attestation nullifier.
   */
  async trackTierAttestation(attestation: HolderAttestation): Promise<{ ok: boolean; nullifier: Nullifier }> {
    const n = attestation.nullifier ?? tierAttestationNullifier(attestation.wallet, attestation.tier, attestation.proofCommitment);
    const result = await this.nullifiers.spend({
      nullifier: n,
      scope: 'clawd:tier-attestation',
      originator: attestation.wallet,
      meta: { tier: attestation.tier },
    });
    if (result.ok) {
      this.attestations.set(n, attestation);
      const bucket = this.compressedState.getOrCreate(BUCKET_TIER_ATTESTATIONS, this.config.treeDepth);
      bucket.append({ nullifier: n, wallet: attestation.wallet, tier: attestation.tier });
    }
    return { ok: result.ok, nullifier: n };
  }

  /**
   * Build the public ZK relay snapshot.
   */
  buildSnapshot(): ZkRelaySnapshot {
    return buildZkRelaySnapshot({
      enabled: this.config.enabled,
      nullifiers: this.nullifiers,
      compressedState: this.compressedState,
      attestations: Array.from(this.attestations.values()),
    });
  }

  /**
   * Human-readable summary (used by /zk slash command).
   */
  formatSnapshot(): string {
    return formatZkSnapshot(this.buildSnapshot());
  }

  /**
   * Verify a Groth16 envelope via the configured verifier (if any).
   */
  async verifyProof(envelope: import('./types.js').ZkProof) {
    return verifyProof(envelope, {
      rpcUrl: this.config.rpcUrl || undefined,
      apiKey: this.config.apiKey || undefined,
      network: 'solana-mainnet',
    });
  }
}

// ── Default export — convenience builders ─────────────────────────────

export function createZkService(opts?: ZkServiceOptions): ZkService {
  return new ZkService(opts);
}

export {
  // nullifier
  NullifierSet,
  deriveNullifier,
  generateNullifier,
  derivePrivateNullifier,
  signEd25519Like,
  // proof
  commitProof,
  verifyProof,
  commitPublicInputs,
  // compressed
  CompressedStateRegistry,
  BUCKET_CALL_RECEIPTS,
  BUCKET_PAYMENT_NULLIFIERS,
  BUCKET_SESSION_LIMITS,
  BUCKET_TIER_ATTESTATIONS,
  // attestation
  mintAttestation,
  verifyAttestation,
  verifyAttestationAsync,
  tierAttestationNullifier,
  tierPublicInputs,
  quickTierChallenge,
  getTierVerifyingKey,
  // relay
  buildZkRelaySnapshot,
  formatZkSnapshot,
  // constants
  PDA_LAMPORTS,
  COMPRESSED_PDA_LAMPORTS,
  DEFAULT_ZK_CONFIG,
};
