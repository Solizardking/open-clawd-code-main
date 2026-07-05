/**
 * ClawdRouter — ZK Primitives Types
 *
 * Implements the four core ZK primitives described at zkcompression.com:
 *
 *   1. Nullifiers       — prevent double-spend / replay
 *   2. Proofs           — Groth16-style verification helpers
 *   3. Compressed State — Merkle-tree based rent-free state
 *   4. Attestations     — ZK-ID style holder tier credentials
 *
 * The router uses these locally to:
 *   • Replay-protect x402 payment nonces
 *   • Let agents prove CLAWD tier without revealing balance
 *   • Compress session / rate-limit state into Merkle roots
 *   • Surface ZK status on the public relay
 *
 * All primitives are pure-JS (Node's `crypto`) so the router can run
 * without an external light-protocol SDK dependency.
 */

// ── Nullifiers ───────────────────────────────────────────────────────

/**
 * A 32-byte nullifier hash. On Solana, this would be the seed of a
 * Compressed PDA (15k lamports) or a regular PDA (890,880 lamports).
 * Locally we represent it as a 64-character hex string.
 */
export type Nullifier = string; // 0x-prefixed 32-byte hex

export interface NullifierRecord {
  /** The nullifier hash itself. */
  nullifier: Nullifier;
  /** When it was first seen (unix ms). */
  createdAt: number;
  /** Domain scope (e.g. "x402:payment", "clawd:tier-proof"). */
  scope: string;
  /** Optional reference to the action it nullifies (tx, request id…). */
  reference?: string;
  /** Wallet / public key that originated the action. */
  originator?: string;
  /** Free-form metadata. */
  meta?: Record<string, string | number | boolean>;
}

export interface NullifierStatus {
  spent: boolean;
  record?: NullifierRecord;
  /** Cost in lamports if it were a regular PDA on Solana. */
  costIfPda: number;
  /** Cost in lamports if it were a Compressed PDA on Solana. */
  costIfCompressedPda: number;
}

// ── Proofs ───────────────────────────────────────────────────────────

/**
 * A Groth16-style proof envelope. We don't run the curve math locally
 * (that needs an on-chain verifier program), but we hash the proof +
 * public inputs into a 32-byte commitment that the on-chain verifier
 * can later check.
 *
 * Field layout (matches the zkCompression nullifier example):
 *   proof[0..64]     = proof_a
 *   proof[64..192]   = proof_b
 *   proof[192..256]  = proof_c
 *   public_inputs    = list of 32-byte chunks
 */
export interface ZkProof {
  /** Raw 256-byte Groth16 proof (base64 or hex). */
  proof: string;
  /** Hex-encoded 32-byte chunks of public inputs. */
  publicInputs: string[];
  /** Verifying key identifier (32-byte hex). */
  verifyingKey: string;
}

export interface ProofCommitment {
  /** 32-byte commitment hash (hex). */
  commitment: string;
  /** SHA-256 of the canonicalized proof bytes (hex). */
  digest: string;
  /** Number of public inputs. */
  publicInputCount: number;
  /** Wall-clock ms. */
  generatedAt: number;
}

export type ProofKind = 'groth16' | 'plonk';

// ── Compressed State (Merkle Tree) ───────────────────────────────────

/**
 * Minimal Merkle tree node. 32 bytes — fits a Poseidon / SHA-256 hash.
 */
export type MerkleHash = string; // 0x-prefixed 32-byte hex

export interface MerkleLeaf {
  /** 32-byte hash of the leaf payload. */
  hash: MerkleHash;
  /** Opaque payload reference (tx sig, compressed account, etc.). */
  reference?: string;
}

export interface MerkleProofStep {
  sibling: MerkleHash;
  /** "left" or "right" relative to the path node. */
  position: 'left' | 'right';
}

export interface MerkleInclusionProof {
  leaf: MerkleHash;
  /** Steps from leaf to root (length = tree depth). */
  path: MerkleProofStep[];
  root: MerkleHash;
  /** Tree depth used to verify. */
  depth: number;
  /** Leaf index in the tree. */
  index: number;
}

export interface CompressedStateBucket {
  /** Stable bucket id, e.g. "session-rate-limits". */
  id: string;
  /** Tree depth (8, 16, 20, 26 — 26 = ZK Compression default). */
  depth: number;
  /** Current Merkle root. */
  root: MerkleHash;
  /** Total leaves inserted. */
  leafCount: number;
  createdAt: number;
  updatedAt: number;
}

// ── Attestations (ZK-ID style) ───────────────────────────────────────

/**
 * A ZK-ID style attestation: "wallet X belongs to tier Y" without
 * revealing the underlying balance. The proof commitment is what gets
 * stored; the actual balance never leaves the holder's machine.
 */
export interface HolderAttestation {
  /** Wallet public key. */
  wallet: string;
  /** Holder tier being proven. */
  tier: 'WHALE' | 'DIAMOND' | 'HOLDER' | 'FREE';
  /** Commitment to the proof (32-byte hex). */
  proofCommitment: string;
  /** Issued-at timestamp. */
  issuedAt: number;
  /** Expiry timestamp. */
  expiresAt: number;
  /** Verifying key used. */
  verifyingKey: string;
  /** Optional nullifier bound to this attestation. */
  nullifier?: Nullifier;
}

export interface AttestationVerification {
  ok: boolean;
  reason?: string;
  attestation?: HolderAttestation;
}

// ── Relay / Aggregation ──────────────────────────────────────────────

export interface ZkRelaySnapshot {
  enabled: boolean;
  nullifiers: {
    count: number;
    byScope: Record<string, number>;
    estimatedCostLamports: {
      ifPda: number;
      ifCompressedPda: number;
    };
  };
  compressedState: {
    buckets: Array<{
      id: string;
      depth: number;
      leafCount: number;
      root: MerkleHash;
    }>;
  };
  attestations: {
    active: number;
    byTier: Record<string, number>;
  };
  capabilities: {
    nullifiers: boolean;
    proofs: boolean;
    compressedState: boolean;
    attestations: boolean;
  };
  /** Cost comparison: regular PDA vs Compressed PDA at 1k entries. */
  economics: {
    perEntry: {
      pda: number;
      compressedPda: number;
    };
    thousandEntries: {
      pda: number;
      compressedPda: number;
      savingsRatio: number;
    };
  };
  generatedAt: string;
}

// ── Configuration ────────────────────────────────────────────────────

export interface ZkConfig {
  enabled: boolean;
  /** Persist nullifiers to disk under this directory. */
  storageDir: string;
  /** RPC URL for on-chain nullifier/state checks (Helius / Triton). */
  rpcUrl: string;
  /** Default tree depth for compressed state buckets. */
  treeDepth: 8 | 16 | 20 | 26;
  /** Default attestation lifetime in seconds. */
  attestationTtlSec: number;
  /** Optional Light Protocol / Helius ZK compression API key. */
  apiKey: string;
}

export const DEFAULT_ZK_CONFIG: ZkConfig = {
  enabled: true,
  storageDir: '~/.zk-router/zk',
  rpcUrl: '',
  treeDepth: 20,
  attestationTtlSec: 5 * 60, // 5 minutes
  apiKey: '',
};

// ── Cost constants (lamports) from zkcompression.com docs ────────────

/** Cost of a regular PDA at rent-exemption. */
export const PDA_LAMPORTS = 890_880;

/** Cost of a Compressed PDA (no rent-exemption required). */
export const COMPRESSED_PDA_LAMPORTS = 15_000;
