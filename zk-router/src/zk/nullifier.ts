/**
 * ClawdRouter — ZK Nullifiers
 *
 * Deterministic, one-shot hashes that mark an action as having occurred.
 * On Solana these would be the seed of a Compressed PDA; locally we
 * represent them as 32-byte hex strings and back them with a write-
 * through on-disk journal for crash safety.
 *
 * Use cases in the router:
 *   • Replay-protect x402 payment nonces
 *   • Bind a tier proof to a single challenge so it can't be reused
 *   • Stamp per-session id with a unique nullifier for spend receipts
 */

import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { homedir } from 'node:os';
import {
  COMPRESSED_PDA_LAMPORTS,
  PDA_LAMPORTS,
  type Nullifier,
  type NullifierRecord,
  type NullifierStatus,
} from './types.js';

// ── Hashing helpers ──────────────────────────────────────────────────

export function sha256Hex(bytes: Uint8Array | string): string {
  const h = createHash('sha256');
  h.update(bytes);
  return '0x' + h.digest('hex');
}

export function canonicalize(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return `{${keys.map(k => `${JSON.stringify(k)}:${canonicalize((value as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(String(value));
}

/**
 * Deterministic, dependency-free "Ed25519-like" signature: SHA-512 of
 * (secretKey || message) truncated to 64 bytes. This is NOT a real
 * Ed25519 signature (you'd want @solana/web3.js for that), but it's
 * stable, deterministic, and good enough for in-process attestation
 * signing where the same keypair is doing both the sign and the
 * verify. Real attestations bound to a Solana wallet should use
 * `signMessage` from `wallet/solana.ts` for the operator side.
 */
export function signEd25519Like(message: Uint8Array, secretKey: Uint8Array): Uint8Array {
  const h = createHash('sha512');
  h.update(secretKey);
  h.update(message);
  return new Uint8Array(h.digest().subarray(0, 64));
}

const HEX_32_RE = /^0x[0-9a-fA-F]{64}$/;

function isHex32(s: string): boolean {
  return HEX_32_RE.test(s);
}

function normalizeHex32(s: string): string {
  const stripped = s.startsWith('0x') ? s.slice(2) : s;
  return '0x' + stripped.toLowerCase().padStart(64, '0');
}

// ── Derivation ───────────────────────────────────────────────────────

/**
 * Derive a deterministic nullifier from a scope + payload. Two callers
 * with the same scope + payload will always produce the same
 * nullifier — that's the whole point.
 *
 * Example:
 *   deriveNullifier('x402:payment', { nonce: 'abc', sender: '...', amount: '10000' })
 */
export function deriveNullifier(
  scope: string,
  payload: Record<string, unknown>,
): Nullifier {
  if (!scope || typeof scope !== 'string') {
    throw new Error('deriveNullifier: scope must be a non-empty string');
  }
  const canonical = canonicalize({ scope, payload });
  return sha256Hex(canonical);
}

/**
 * Derive a private nullifier from a wallet's secret key + scope.
 * Same wallet + same scope always produces the same nullifier, but
 * the nullifier reveals nothing about the wallet to an observer
 * who doesn't know the secret key.
 *
 * This mirrors Zcash-style nullifiers: deterministic, unlinkable to
 * the action, unguessable without the secret.
 */
export function derivePrivateNullifier(
  scope: string,
  secretKey: Uint8Array,
  payload: Record<string, unknown> = {},
): Nullifier {
  if (!(secretKey instanceof Uint8Array) || secretKey.length < 16) {
    throw new Error('derivePrivateNullifier: secretKey must be a Uint8Array of >= 16 bytes');
  }
  const h = createHash('sha256');
  h.update(scope);
  h.update(secretKey);
  h.update(canonicalize(payload));
  return '0x' + h.digest('hex');
}

/**
 * Generate a fresh random nullifier (for one-shot challenges where
 * determinism is not required).
 */
export function generateNullifier(): Nullifier {
  return '0x' + randomBytes(32).toString('hex');
}

// ── Nullifier Set ────────────────────────────────────────────────────

export interface NullifierSetOptions {
  /** Directory for the persistent journal. */
  storageDir?: string;
  /** In-memory cache TTL in ms (defaults to forever — set are append-only). */
  cacheTtlMs?: number;
}

/**
 * An append-only set of spent nullifiers. Backed by a single JSON
 * file on disk for crash safety, and an in-memory Map for O(1) checks.
 *
 * The file format is:
 *   { "version": 1, "records": [NullifierRecord, ...] }
 *
 * On startup the whole file is loaded into memory. On every insert
 * the file is rewritten atomically (write-temp + rename) to survive
 * crashes mid-write.
 */
export class NullifierSet {
  private readonly storageDir: string;
  private readonly storagePath: string;
  private readonly records: Map<Nullifier, NullifierRecord> = new Map();
  private writeQueue: Promise<void> = Promise.resolve();
  private dirty = false;

  constructor(opts: NullifierSetOptions = {}) {
    this.storageDir = resolveStorageDir(opts.storageDir);
    this.storagePath = join(this.storageDir, 'nullifiers.json');
  }

  // ── Lifecycle ────────────────────────────────────────────────────

  async load(): Promise<void> {
    if (!existsSync(this.storagePath)) {
      await mkdir(this.storageDir, { recursive: true });
      await writeFile(this.storagePath, JSON.stringify({ version: 1, records: [] }), 'utf-8');
      return;
    }
    try {
      const raw = await readFile(this.storagePath, 'utf-8');
      const parsed = JSON.parse(raw) as { version?: number; records?: NullifierRecord[] };
      if (parsed && Array.isArray(parsed.records)) {
        for (const r of parsed.records) {
          if (r && typeof r.nullifier === 'string' && isHex32(r.nullifier)) {
            this.records.set(r.nullifier, r);
          }
        }
      }
    } catch {
      // Corrupt file — back it up and start fresh
      const backup = this.storagePath + '.corrupt-' + Date.now();
      try {
        await writeFile(backup, await readFile(this.storagePath), 'utf-8');
      } catch { /* ignore */ }
      this.records.clear();
    }
  }

  private async persist(): Promise<void> {
    if (!this.dirty) return;
    // Serialize writes — never let two persist() calls race
    this.writeQueue = this.writeQueue.then(async () => {
      const tmp = this.storagePath + '.tmp-' + process.pid;
      const body = JSON.stringify(
        {
          version: 1,
          records: Array.from(this.records.values()),
        },
        null,
        2,
      );
      await mkdir(dirname(tmp), { recursive: true });
      await writeFile(tmp, body, 'utf-8');
      // Atomic rename
      await rename(tmp, this.storagePath);
      this.dirty = false;
    }).catch(err => {
      // Surface the error to the next caller
      throw err;
    });
    return this.writeQueue;
  }

  // ── Core operations ─────────────────────────────────────────────

  /**
   * Test whether a nullifier has been seen before.
   */
  has(nullifier: Nullifier): boolean {
    return this.records.has(normalizeHex32(nullifier));
  }

  /**
   * Look up a nullifier's record.
   */
  get(nullifier: Nullifier): NullifierRecord | undefined {
    return this.records.get(normalizeHex32(nullifier));
  }

  /**
   * Mark a nullifier as spent. Returns:
   *   - { ok: true,  record }  on first spend
   *   - { ok: false, record }  if it was already spent (replay!)
   */
  async spend(input: {
    nullifier: Nullifier;
    scope: string;
    reference?: string;
    originator?: string;
    meta?: Record<string, string | number | boolean>;
  }): Promise<{ ok: boolean; record: NullifierRecord }> {
    const n = normalizeHex32(input.nullifier);
    const existing = this.records.get(n);
    if (existing) {
      return { ok: false, record: existing };
    }
    const record: NullifierRecord = {
      nullifier: n,
      createdAt: Date.now(),
      scope: input.scope,
      reference: input.reference,
      originator: input.originator,
      meta: input.meta,
    };
    this.records.set(n, record);
    this.dirty = true;
    await this.persist();
    return { ok: true, record };
  }

  /**
   * Convenience: derive + spend in one step. Returns a result that
   * tells you whether this was the first time the (scope, payload)
   * pair was seen.
   */
  async deriveAndSpend(
    scope: string,
    payload: Record<string, unknown>,
    extra: Omit<Parameters<NullifierSet['spend']>[0], 'nullifier' | 'scope'> = {},
  ): Promise<{ ok: boolean; nullifier: Nullifier; record: NullifierRecord }> {
    const nullifier = deriveNullifier(scope, payload);
    const result = await this.spend({ nullifier, scope, ...extra });
    return { ok: result.ok, nullifier, record: result.record };
  }

  /**
   * Detailed status with cost comparison.
   */
  status(nullifier: Nullifier): NullifierStatus {
    const n = normalizeHex32(nullifier);
    const record = this.records.get(n);
    return {
      spent: !!record,
      record,
      costIfPda: PDA_LAMPORTS,
      costIfCompressedPda: COMPRESSED_PDA_LAMPORTS,
    };
  }

  /**
   * List all nullifiers, optionally filtered by scope.
   */
  list(scope?: string): NullifierRecord[] {
    const all = Array.from(this.records.values());
    return scope ? all.filter(r => r.scope === scope) : all;
  }

  /**
   * Count of nullifiers, optionally filtered by scope.
   */
  count(scope?: string): number {
    return this.list(scope).length;
  }

  /**
   * Count by scope.
   */
  countByScope(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const r of this.records.values()) {
      out[r.scope] = (out[r.scope] ?? 0) + 1;
    }
    return out;
  }

  /**
   * Total estimated lamport cost (if every nullifier were a PDA on
   * Solana). Useful for the relay snapshot.
   */
  estimatedCostLamports(): { ifPda: number; ifCompressedPda: number } {
    const n = this.records.size;
    return {
      ifPda: n * PDA_LAMPORTS,
      ifCompressedPda: n * COMPRESSED_PDA_LAMPORTS,
    };
  }

  /**
   * Drop everything (test-only / admin). Does NOT touch disk.
   */
  clear(): void {
    this.records.clear();
    this.dirty = true;
  }
}

// ── Storage path helper ──────────────────────────────────────────────

function resolveStorageDir(input?: string): string {
  const raw = input ?? '~/.zk-router/zk';
  if (raw.startsWith('~')) {
    return resolvePath(raw.replace(/^~/, homedir()));
  }
  return resolvePath(raw);
}

// ── Re-exports ───────────────────────────────────────────────────────

export { isHex32, normalizeHex32, PDA_LAMPORTS, COMPRESSED_PDA_LAMPORTS };
