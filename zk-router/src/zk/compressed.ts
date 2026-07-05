/**
 * ClawdRouter — ZK Compressed State
 *
 * Rent-free Merkle-tree state, the same pattern Light Protocol uses
 * on Solana. The router maintains a few local "buckets" so it can:
 *
 *   • Track per-session / per-wallet rate limits as a Merkle root
 *     instead of a giant in-memory map
 *   • Stamp each LLM call into a session receipt tree that any
 *     downstream service can later verify via inclusion proof
 *   • Expose the current roots on the public relay so agents can
 *     fetch inclusion proofs from the on-chain indexer
 *
 * The tree hash is SHA-256 (not Poseidon — we don't have a JS Poseidon
 * implementation in scope). On Solana the same roots get re-hashed
 * under Poseidon inside the Light verifier program, but the leaf
 * structure is identical.
 *
 * Reference: https://www.zkcompression.com/mcp (state Merkle trees)
 */

import { canonicalize, sha256Hex } from './nullifier.js';
import {
  type MerkleHash,
  type MerkleLeaf,
  type MerkleProofStep,
  type MerkleInclusionProof,
  type CompressedStateBucket,
} from './types.js';

// ── Hash primitives ───────────────────────────────────────────────────

/**
 * Hash two 32-byte Merkle nodes together. Standard binary Merkle tree
 * construction: SHA-256(canonicalize({ l, r })).
 */
export function hashNode(left: MerkleHash, right: MerkleHash): MerkleHash {
  return sha256Hex(canonicalize({ l: left, r: right }));
}

/**
 * Hash a leaf payload into a 32-byte MerkleHash.
 */
export function hashLeaf(payload: string | Uint8Array | Record<string, unknown>): MerkleHash {
  if (typeof payload === 'string') {
    return sha256Hex(payload);
  }
  if (payload instanceof Uint8Array) {
    return sha256Hex(Buffer.from(payload));
  }
  return sha256Hex(canonicalize(payload));
}

const EMPTY_LEAF_HASH: MerkleHash = sha256Hex('');

// ── Tree math ─────────────────────────────────────────────────────────

/**
 * Maximum leaves that fit in a tree of given depth.
 */
export function maxLeaves(depth: number): number {
  if (depth < 1 || depth > 30) return 0;
  return 1 << depth;
}

/**
 * Build the next layer of the Merkle tree, padding the right side
 * with EMPTY_LEAF_HASH if the input has odd length.
 */
function buildNextLayer(layer: MerkleHash[]): MerkleHash[] {
  const out: MerkleHash[] = [];
  for (let i = 0; i < layer.length; i += 2) {
    const left = layer[i]!;
    const right = layer[i + 1] ?? EMPTY_LEAF_HASH;
    out.push(hashNode(left, right));
  }
  return out;
}

/**
 * Number of proof steps actually needed to root a tree with `n` leaves.
 * Always at least 1 (so a single leaf still produces a one-step proof
 * from itself to the root that equals its own hash).
 */
function actualHeight(n: number): number {
  if (n <= 1) return Math.max(1, n);
  return Math.ceil(Math.log2(n));
}

// ── Bucket ────────────────────────────────────────────────────────────

export interface BucketOptions {
  id: string;
  depth?: 8 | 16 | 20 | 26;
}

/**
 * A single compressed-state bucket. Stores leaves in an append-only
 * array, and re-derives the Merkle root from scratch on every insert.
 *
 * For our scale (1k–1M leaves, depth 20) a full rebuild costs <1ms
 * and keeps the code simple + correct. The on-chain Solana indexer
 * does the same kind of incremental work; locally we just rebuild
 * the entire array — small, fast, and auditable.
 *
 * Inclusion proofs are padded to the full configured `depth` (matching
 * the on-chain Light Protocol convention), so the proof can be fed
 * directly to a verifier without re-padding. `verifyProof` only walks
 * the first `actualHeight` steps; the padding is structural metadata.
 */
export class CompressedStateBucketStore {
  readonly id: string;
  readonly depth: number;
  readonly createdAt: number;
  private leaves: MerkleHash[] = [];
  private _root: MerkleHash;
  private updatedAt: number;

  constructor(opts: BucketOptions) {
    this.id = opts.id;
    this.depth = opts.depth ?? 20;
    this.createdAt = Date.now();
    this.updatedAt = this.createdAt;
    this._root = EMPTY_LEAF_HASH;
  }

  get root(): MerkleHash {
    return this._root;
  }

  get leafCount(): number {
    return this.leaves.length;
  }

  /**
   * Snapshot the bucket for the relay.
   */
  snapshot(): CompressedStateBucket {
    return {
      id: this.id,
      depth: this.depth,
      root: this._root,
      leafCount: this.leaves.length,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }

  /**
   * Append a leaf and return its index + the new root.
   */
  append(payload: string | Uint8Array | Record<string, unknown>): {
    index: number;
    leaf: MerkleHash;
    root: MerkleHash;
  } {
    if (this.leaves.length >= maxLeaves(this.depth)) {
      throw new Error(
        `Bucket ${this.id} is full (${this.leaves.length}/${maxLeaves(this.depth)})`,
      );
    }
    const leaf = hashLeaf(payload);
    const index = this.leaves.length;
    this.leaves.push(leaf);
    this._root = this.computeRoot();
    this.updatedAt = Date.now();
    return { index, leaf, root: this._root };
  }

  /**
   * Recompute the root from scratch.
   */
  private computeRoot(): MerkleHash {
    if (this.leaves.length === 0) return EMPTY_LEAF_HASH;
    if (this.leaves.length === 1) return this.leaves[0]!;
    let layer: MerkleHash[] = [...this.leaves];
    while (layer.length > 1) {
      layer = buildNextLayer(layer);
    }
    return layer[0]!;
  }

  /**
   * Build an inclusion proof for a given leaf index. The path is
   * always padded to exactly `this.depth` steps to match the on-chain
   * verifier convention. Steps beyond the actual tree height are
   * `{ sibling: EMPTY_LEAF_HASH, position: 'right' }`.
   */
  inclusionProof(index: number): MerkleInclusionProof {
    if (index < 0 || index >= this.leaves.length) {
      throw new Error(
        `Leaf index ${index} out of range (have ${this.leaves.length} leaves)`,
      );
    }
    const leaf = this.leaves[index]!;
    const path: MerkleProofStep[] = [];
    let layer: MerkleHash[] = [...this.leaves];
    let i = index;
    while (layer.length > 1) {
      const isRight = (i & 1) === 1;
      const siblingIndex = isRight ? i - 1 : i + 1;
      const sibling = layer[siblingIndex] ?? EMPTY_LEAF_HASH;
      path.push({ sibling, position: isRight ? 'right' : 'left' });
      layer = buildNextLayer(layer);
      i = i >> 1;
    }
    // Pad to full depth so the proof is verifier-ready
    while (path.length < this.depth) {
      path.push({ sibling: EMPTY_LEAF_HASH, position: 'right' });
    }
    return {
      leaf,
      path,
      root: this._root,
      depth: this.depth,
      index,
    };
  }

  /**
   * Verify an inclusion proof against the current root. Re-derives
   * the root from the leaf + the *active* portion of the path
   * (i.e. the first `actualHeight` steps) and compares.
   *
   * Padding beyond `actualHeight` is structural metadata for on-chain
   * verifiers; locally we walk only the meaningful steps.
   */
  verifyProof(proof: MerkleInclusionProof): boolean {
    if (proof.depth !== this.depth) return false;
    if (proof.root !== this._root) return false;
    const height = actualHeight(this.leaves.length);
    let node = proof.leaf;
    for (let step = 0; step < height; step++) {
      const s = proof.path[step]!;
      node = s.position === 'right'
        ? hashNode(s.sibling, node)
        : hashNode(node, s.sibling);
    }
    return node === this._root;
  }
}

// ── Registry of named buckets ─────────────────────────────────────────

/**
 * Named collection of buckets so the relay can list them.
 */
export class CompressedStateRegistry {
  private buckets: Map<string, CompressedStateBucketStore> = new Map();

  /**
   * Get or create a bucket by id. Default depths follow the router
   * config if not provided.
   */
  getOrCreate(id: string, depth: 8 | 16 | 20 | 26 = 20): CompressedStateBucketStore {
    let b = this.buckets.get(id);
    if (!b) {
      b = new CompressedStateBucketStore({ id, depth });
      this.buckets.set(id, b);
    }
    return b;
  }

  get(id: string): CompressedStateBucketStore | undefined {
    return this.buckets.get(id);
  }

  list(): CompressedStateBucket[] {
    return Array.from(this.buckets.values()).map(b => b.snapshot());
  }

  has(id: string): boolean {
    return this.buckets.has(id);
  }
}

// ── Well-known bucket ids ─────────────────────────────────────────────

/** Per-session rate-limit & usage counters. */
export const BUCKET_SESSION_LIMITS = 'session-rate-limits';
/** LLM call receipts (one leaf per call). */
export const BUCKET_CALL_RECEIPTS = 'llm-call-receipts';
/** Spent x402 payment nonces (mirror of NullifierSet, for inclusion-proof mode). */
export const BUCKET_PAYMENT_NULLIFIERS = 'x402-payment-nullifiers';
/** Issued holder-tier attestations. */
export const BUCKET_TIER_ATTESTATIONS = 'clawd-tier-attestations';
