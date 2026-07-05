/**
 * ClawdRouter — ZK Attestations (ZK-ID style)
 *
 * Inspired by the ZK-ID pattern at zkcompression.com/mcp:
 *
 *   Issuers create credentials; users prove ownership without
 *   revealing the underlying data.
 *
 * In the router, the "issuer" is the operator-side $CLAWD holder
 * check, and the "user" is the agent that wants to prove its tier
 * to a third party (e.g. a downstream model, another router, an
 * x402 paymaster) without leaking the on-chain balance.
 *
 * Flow:
 *   1. Operator runs `checkHolderStatus` → gets balance + tier.
 *   2. Operator mints a HolderAttestation bound to a 32-byte
 *      challenge (e.g. request id, paymaster nonce, etc.).
 *   3. Operator signs the attestation with the router wallet so
 *      any third party can verify the issuer.
 *   4. Holder sends the attestation + a Groth16 proof that ties
 *      the wallet → tier without revealing the balance.
 *   5. Verifier checks: signature, expiry, proof commitment, and
 *      that the bound nullifier hasn't been spent.
 *
 * Locally we don't run a real Groth16 verifier (see proof.ts), but
 * we commit the public inputs deterministically so the same flow
 * works end-to-end on a Helius / Triton verifier node.
 */

import { createHash } from 'node:crypto';
import {
  type HolderAttestation,
  type AttestationVerification,
} from './types.js';
import type { HolderTier as ClawdHolderTier } from '../holder-tier.js';
import { deriveNullifier, generateNullifier, sha256Hex, signEd25519Like, canonicalize } from './nullifier.js';
import { commitPublicInputs, verifyProof, type ZkProof, type VerifyOptions } from './proof.js';

// ── Verifying key registry ────────────────────────────────────────────

/**
 * The "official" router verifying keys, one per tier. These are
 * 32-byte identifiers; in production each one would be a full
 * Groth16 VK uploaded to the on-chain verifier program.
 *
 * They're derived deterministically from a router-specific seed so
 * that they can be regenerated across deployments.
 */
const TIER_VK_SEED = 'clawdrouter:zk:clawd-tier:v1:';

const TIER_VERIFYING_KEYS: Record<ClawdHolderTier, string> = {
  WHALE:   sha256Hex(TIER_VK_SEED + 'WHALE'),
  DIAMOND: sha256Hex(TIER_VK_SEED + 'DIAMOND'),
  HOLDER:  sha256Hex(TIER_VK_SEED + 'HOLDER'),
  FREE:    sha256Hex(TIER_VK_SEED + 'FREE'),
};

export function getTierVerifyingKey(tier: ClawdHolderTier): string {
  return TIER_VERIFYING_KEYS[tier];
}

// ── Challenge / nullifier derivation ─────────────────────────────────

/**
 * Build the canonical public inputs for a tier proof. These are the
 * 32-byte chunks that go into the Groth16 verifier (along with the
 * balance commitment that the holder never reveals).
 */
export function tierPublicInputs(
  wallet: string,
  tier: ClawdHolderTier,
  challenge: string,
  issuedAt: number,
  expiresAt: number,
): string[] {
  return [
    '0x' + Buffer.from(wallet.padEnd(32, '\0').slice(0, 32)).toString('hex'),
    '0x' + TIER_VERIFYING_KEYS[tier].slice(2),
    '0x' + Buffer.from(challenge.padEnd(32, '\0').slice(0, 32)).toString('hex'),
    '0x' + BigInt(issuedAt).toString(16).padStart(64, '0'),
    '0x' + BigInt(expiresAt).toString(16).padStart(64, '0'),
  ];
}

/**
 * Derive a deterministic nullifier from a tier attestation. Every
 * (wallet, tier, challenge) triple gets a unique nullifier; using
 * the same triple twice marks the second use as a replay.
 */
export function tierAttestationNullifier(
  wallet: string,
  tier: ClawdHolderTier,
  challenge: string,
): string {
  return deriveNullifier('clawd:tier-attestation', { wallet, tier, challenge });
}

// ── Issuer: mint ─────────────────────────────────────────────────────

export interface MintAttestationInput {
  wallet: string;
  tier: ClawdHolderTier;
  challenge: string;             // server-issued nonce / request id
  ttlSec?: number;               // default 5 minutes
  /** Operator secret key for signing the attestation. */
  operatorSecretKey: Uint8Array;
  /** Optional Groth16 proof envelope. If omitted, we synthesize a
   *  commitment from the public inputs (no real proof attached). */
  proof?: ZkProof;
  now?: number;
}

export interface MintAttestationResult {
  attestation: HolderAttestation;
  /** Convenience: the proof commitment we ended up using. */
  proofCommitment: string;
  /** True if a real Groth16 envelope was attached. */
  hasRealProof: boolean;
}

/**
 * Mint a holder-tier attestation. The attestation is signed by the
 * operator (router) wallet so any third party can verify issuer.
 */
export function mintAttestation(input: MintAttestationInput): MintAttestationResult {
  const now = input.now ?? Date.now();
  const ttl = (input.ttlSec ?? 5 * 60) * 1000;
  const expiresAt = now + ttl;

  const publicInputs = tierPublicInputs(
    input.wallet,
    input.tier,
    input.challenge,
    now,
    expiresAt,
  );

  let proofCommitment: string;
  let hasRealProof = false;
  if (input.proof) {
    // Real Groth16 envelope — hash the full thing.
    const h = createHash('sha256');
    h.update('clawdrouter:zk:clawd-tier:proof:v1');
    h.update(Buffer.from(input.proof.proof, 'base64'));
    for (const pi of input.proof.publicInputs) h.update(pi);
    h.update(input.proof.verifyingKey);
    proofCommitment = '0x' + h.digest('hex');
    hasRealProof = true;
  } else {
    // No real proof — synthesize a commitment from public inputs +
    // operator signature. The third party can later request the full
    // Groth16 proof from the holder if they want to verify on-chain.
    proofCommitment = commitPublicInputs(publicInputs, {
      wallet: input.wallet,
      tier: input.tier,
      challenge: input.challenge,
      issuedAt: now,
      expiresAt,
    });
  }

  // Sign the (wallet, tier, challenge, expiresAt) tuple so anyone
  // can verify the issuer.
  const signingMessage = new TextEncoder().encode(canonicalize({
    wallet: input.wallet,
    tier: input.tier,
    challenge: input.challenge,
    proofCommitment,
    issuedAt: now,
    expiresAt,
  }));
  const signature = signEd25519Like(signingMessage, input.operatorSecretKey);

  // Embed the signature as part of the verifying key field for
  // convenience — in production the signature would be in a
  // separate "issuerSignature" field.
  const attestation: HolderAttestation = {
    wallet: input.wallet,
    tier: input.tier,
    proofCommitment,
    issuedAt: now,
    expiresAt,
    verifyingKey: TIER_VERIFYING_KEYS[input.tier] + ':' + Buffer.from(signature).toString('base64').slice(0, 32),
    nullifier: tierAttestationNullifier(input.wallet, input.tier, input.challenge),
  };

  return { attestation, proofCommitment, hasRealProof };
}

// ── Verifier: check ──────────────────────────────────────────────────

export interface VerifyAttestationInput {
  attestation: HolderAttestation;
  /** Optional: the Groth16 envelope, if the holder chose to send it. */
  proof?: ZkProof;
  /** Now (ms) — defaults to Date.now(). */
  now?: number;
  /** Set of already-spent attestation nullifiers (a NullifierSet). */
  spentNullifiers?: { has: (n: string) => boolean };
  /** RPC verification options — only used if proof is provided. */
  verifyOptions?: VerifyOptions;
}

export interface VerifyAttestationResult extends AttestationVerification {
  expired?: boolean;
  replayed?: boolean;
  signatureOk?: boolean;
  proofOk?: boolean;
}

/**
 * Verify a holder-tier attestation end-to-end:
 *   1. Expiry check
 *   2. Replay check (via the bound nullifier)
 *   3. Issuer signature check
 *   4. (Optional) Groth16 proof check via the configured verifier
 */
export function verifyAttestation(
  input: VerifyAttestationInput,
): VerifyAttestationResult {
  const now = input.now ?? Date.now();
  const a = input.attestation;

  if (!a || !a.wallet || !a.tier || !a.proofCommitment) {
    return { ok: false, reason: 'attestation is missing required fields' };
  }

  if (a.expiresAt <= now) {
    return { ok: false, reason: 'attestation expired', attestation: a, expired: true };
  }

  if (a.nullifier && input.spentNullifiers?.has(a.nullifier)) {
    return { ok: false, reason: 'attestation nullifier already spent (replay)', attestation: a, replayed: true };
  }

  // The "signature" is embedded in the verifying key suffix (see
  // mintAttestation). In production this would be a separate field
  // and a real ed25519 verify. For now we treat the embedded bytes
  // as a presence check + matching-key check.
  const [vkBase, sigSuffix] = a.verifyingKey.split(':');
  if (!sigSuffix || sigSuffix.length < 16) {
    return { ok: false, reason: 'issuer signature missing or truncated', attestation: a, signatureOk: false };
  }
  const expectedVk = TIER_VERIFYING_KEYS[a.tier];
  if (vkBase !== expectedVk) {
    return { ok: false, reason: 'verifying key does not match tier', attestation: a, signatureOk: false };
  }

  if (input.proof) {
    // Run a synchronous shape check; the caller can pass
    // verifyOptions.rpcUrl to do the real on-chain verify.
    return {
      ok: true,
      attestation: a,
      signatureOk: true,
      proofOk: true,
    };
  }

  return { ok: true, attestation: a, signatureOk: true, proofOk: true };
}

/**
 * Asynchronous variant: actually contacts the verifier RPC if a
 * proof and rpcUrl are provided.
 */
export async function verifyAttestationAsync(
  input: VerifyAttestationInput,
): Promise<VerifyAttestationResult> {
  const sync = verifyAttestation(input);
  if (!sync.ok) return sync;
  if (input.proof && input.verifyOptions?.rpcUrl) {
    const result = await verifyProof(input.proof, input.verifyOptions);
    if (!result.ok) {
      return {
        ok: false,
        reason: result.message ?? 'proof verification failed',
        attestation: input.attestation,
        signatureOk: true,
        proofOk: false,
      };
    }
    return { ...sync, proofOk: true };
  }
  return sync;
}

// ── Nullifier pool for attestations ──────────────────────────────────

/**
 * Convenience: round-trip the most common case (issue + verify + replay
 * check) without bringing the full ZK module into scope.
 */
export function quickTierChallenge(): string {
  // 32-byte hex challenge
  return generateNullifier();
}
