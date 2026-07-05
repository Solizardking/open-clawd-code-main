/**
 * ClawdRouter — ZK Proof helpers
 *
 * The router does NOT run a Groth16 verifier locally (that would be
 * ~200k CU on Solana and requires bn254 / alt-bn128 curve ops that
 * are not available in pure Node). What it does locally:
 *
 *   • Canonicalize a Groth16 proof envelope (proof_a, proof_b, proof_c
 *     + public inputs) into a stable byte string.
 *   • Hash that byte string into a 32-byte commitment that the
 *     on-chain verifier can later reference.
 *   • Verify envelope structure (correct byte length, public inputs
 *     are 32-byte chunks, verifying key present).
 *   • Optional: forward a proof to a Light Protocol / Helius endpoint
 *     for real on-chain verification.
 *
 * Reference: https://www.zkcompression.com/mcp (Groth16 example)
 */

import { createHash } from 'node:crypto';
import {
  type ZkProof,
  type ProofCommitment,
  type ProofKind,
} from './types.js';
import { sha256Hex, canonicalize } from './nullifier.js';

type ByteArray = Uint8Array<ArrayBufferLike>;

// ── Envelope shape & lengths (from zkcompression Groth16 example) ─────

/** proof_a — G1 point, 64 bytes uncompressed. */
const PROOF_A_BYTES = 64;
/** proof_b — G2 point, 128 bytes uncompressed. */
const PROOF_B_BYTES = 128;
/** proof_c — G1 point, 64 bytes uncompressed. */
const PROOF_C_BYTES = 64;
/** Total Groth16 proof length. */
const PROOF_TOTAL_BYTES = PROOF_A_BYTES + PROOF_B_BYTES + PROOF_C_BYTES;

// ── Decode proof bytes ────────────────────────────────────────────────

/**
 * Decode a proof envelope into a 256-byte Buffer. Accepts:
 *   • 0x-prefixed hex
 *   • plain hex
 *   • standard base64
 *   • node Buffer
 */
export function decodeProofBytes(proof: string | Uint8Array): ByteArray {
  if (proof instanceof Uint8Array) {
    if (proof.length !== PROOF_TOTAL_BYTES) {
      throw new Error(
        `Invalid proof length: expected ${PROOF_TOTAL_BYTES} bytes, got ${proof.length}`,
      );
    }
    return proof;
  }
  if (typeof proof !== 'string' || proof.length === 0) {
    throw new Error('Proof must be a non-empty string or Uint8Array');
  }
  let buf: ByteArray;
  if (proof.startsWith('0x') || /^[0-9a-fA-F]+$/.test(proof)) {
    const hex = proof.startsWith('0x') ? proof.slice(2) : proof;
    if (hex.length % 2 !== 0) throw new Error('Hex proof has odd length');
    buf = new Uint8Array(hex.length / 2);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
  } else {
    // Assume base64
    buf = new Uint8Array(Buffer.from(proof, 'base64'));
  }
  if (buf.length !== PROOF_TOTAL_BYTES) {
    throw new Error(
      `Invalid proof length: expected ${PROOF_TOTAL_BYTES} bytes, got ${buf.length}`,
    );
  }
  return buf;
}

function decodePublicInput(pi: string): ByteArray {
  if (typeof pi !== 'string' || pi.length === 0) {
    throw new Error('public input must be a non-empty hex string');
  }
  const hex = pi.startsWith('0x') ? pi.slice(2) : pi;
  if (!/^[0-9a-fA-F]+$/.test(hex)) {
    throw new Error('public input must be hex');
  }
  if (hex.length !== 64) {
    throw new Error(`public input must be 32 bytes (64 hex chars), got ${hex.length / 2}`);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function decodeVerifyingKey(vk: string): ByteArray {
  if (typeof vk !== 'string' || vk.length === 0) {
    throw new Error('verifying key must be a non-empty hex string');
  }
  const hex = vk.startsWith('0x') ? vk.slice(2) : vk;
  if (!/^[0-9a-fA-F]+$/.test(hex)) {
    throw new Error('verifying key must be hex');
  }
  if (hex.length !== 64) {
    throw new Error(`verifying key must be 32 bytes, got ${hex.length / 2}`);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

// ── Validation ────────────────────────────────────────────────────────

export interface ProofValidationResult {
  ok: boolean;
  errors: string[];
  kind: ProofKind;
  proofBytes: ByteArray;
  publicInputBytes: ByteArray[];
  verifyingKeyBytes: ByteArray;
}

/**
 * Validate a proof envelope structurally. We don't run the curve
 * math — we just check shapes so the caller knows the on-chain
 * verifier will accept the byte layout.
 */
export function validateProof(envelope: ZkProof): ProofValidationResult {
  const errors: string[] = [];
  let proofBytes: ByteArray = new Uint8Array();
  let publicInputBytes: ByteArray[] = [];
  let verifyingKeyBytes: ByteArray = new Uint8Array();

  try {
    proofBytes = decodeProofBytes(envelope.proof);
  } catch (err) {
    errors.push((err as Error).message);
  }

  if (!Array.isArray(envelope.publicInputs)) {
    errors.push('publicInputs must be an array of 32-byte hex strings');
  } else {
    for (let i = 0; i < envelope.publicInputs.length; i++) {
      try {
        publicInputBytes.push(decodePublicInput(envelope.publicInputs[i]!));
      } catch (err) {
        errors.push(`publicInputs[${i}]: ${(err as Error).message}`);
      }
    }
  }

  try {
    verifyingKeyBytes = decodeVerifyingKey(envelope.verifyingKey);
  } catch (err) {
    errors.push(`verifyingKey: ${(err as Error).message}`);
  }

  return {
    ok: errors.length === 0,
    errors,
    kind: 'groth16',
    proofBytes,
    publicInputBytes,
    verifyingKeyBytes,
  };
}

// ── Commitment ────────────────────────────────────────────────────────

/**
 * Compute a stable commitment hash for a proof envelope.
 *
 * The canonicalization is:
 *   1. Encode proof bytes (256 bytes, little-endian kept as-is)
 *   2. Encode each public input as 32 bytes
 *   3. Encode verifying key (32 bytes)
 *   4. SHA-256 the concatenation
 *
 * Two callers with the same envelope always get the same commitment,
 * so the commitment is safe to use as a cache key or nullifier seed.
 */
export function commitProof(envelope: ZkProof): ProofCommitment {
  const v = validateProof(envelope);
  if (!v.ok) {
    throw new Error(`Invalid proof envelope: ${v.errors.join('; ')}`);
  }
  const h = createHash('sha256');
  h.update(v.proofBytes);
  for (const pi of v.publicInputBytes) h.update(pi);
  h.update(v.verifyingKeyBytes);
  const digest = h.digest('hex');
  return {
    commitment: '0x' + digest,
    digest,
    publicInputCount: v.publicInputBytes.length,
    generatedAt: Date.now(),
  };
}

/**
 * Lower-level: commit arbitrary public inputs + context. Useful for
 * tier proofs and session receipts that don't carry a full Groth16
 * envelope but still need a stable hash.
 */
export function commitPublicInputs(
  publicInputs: Array<string | Uint8Array>,
  context?: Record<string, unknown>,
): string {
  const h = createHash('sha256');
  h.update('clawdrouter:zk:pi:v1');
  for (const pi of publicInputs) {
    h.update(typeof pi === 'string' ? decodePublicInput(pi) : pi);
  }
  if (context) {
    h.update(canonicalize(context));
  }
  return '0x' + h.digest('hex');
}

// ── Optional RPC verification ────────────────────────────────────────

export interface VerifyOptions {
  /** RPC URL for a Helius / Triton node that supports ZK compression. */
  rpcUrl?: string;
  /** API key for the Light Protocol / Helius ZK compression endpoint. */
  apiKey?: string;
  /** Network — mainnet or devnet. */
  network?: 'solana-mainnet' | 'solana-devnet';
}

export interface VerifyResult {
  /** true if the on-chain verifier returned success. */
  ok: boolean;
  /** Verifier source — "local-shape" (default) or "rpc" when forwarded. */
  source: 'local-shape' | 'rpc';
  /** Server-reported status if RPC was contacted. */
  remoteStatus?: number;
  /** Free-form message. */
  message?: string;
  /** Parsed body if RPC was contacted. */
  body?: unknown;
}

/**
 * Verify a Groth16 proof envelope. By default this only checks the
 * shape (lengths, hex format). If `rpcUrl` is provided, the proof is
 * forwarded to a Helius / Triton endpoint that supports the
 * ZK Compression proof verifier program.
 */
export async function verifyProof(
  envelope: ZkProof,
  opts: VerifyOptions = {},
): Promise<VerifyResult> {
  const validation = validateProof(envelope);
  if (!validation.ok) {
    return {
      ok: false,
      source: 'local-shape',
      message: `Invalid envelope: ${validation.errors.join('; ')}`,
    };
  }

  if (!opts.rpcUrl) {
    return {
      ok: true,
      source: 'local-shape',
      message:
        'Structural validation passed. Provide rpcUrl to forward to a verifier-enabled RPC for on-chain check.',
    };
  }

  // Forward to a verifier-enabled RPC. We don't bake in a specific
  // program ID; the operator configures the endpoint via the env.
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (opts.apiKey) headers['Authorization'] = `Bearer ${opts.apiKey}`;
    const response = await fetch(opts.rpcUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'clawdrouter-zk-verify',
        method: 'verifyProof',
        params: {
          network: opts.network ?? 'solana-mainnet',
          proof: Buffer.from(validation.proofBytes).toString('base64'),
          publicInputs: validation.publicInputBytes.map(b =>
            '0x' + Buffer.from(b).toString('hex'),
          ),
          verifyingKey: '0x' + Buffer.from(validation.verifyingKeyBytes).toString('hex'),
        },
      }),
    });
    const body = await response.json().catch(() => null) as unknown;
    return {
      ok: response.ok,
      source: 'rpc',
      remoteStatus: response.status,
      body,
    };
  } catch (err) {
    return {
      ok: false,
      source: 'rpc',
      message: `RPC verify failed: ${(err as Error).message}`,
    };
  }
}

// ── Re-exports ────────────────────────────────────────────────────────

export {
  PROOF_A_BYTES,
  PROOF_B_BYTES,
  PROOF_C_BYTES,
  PROOF_TOTAL_BYTES,
};

export { sha256Hex };
export type { ZkProof };
