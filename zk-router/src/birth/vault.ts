/**
 * ClawdRouter — Birth Vault
 *
 * The on-disk store for the sponsored OpenRouter key. The vault is
 * wallet-bound: every receipt we hand back to the orchestrator carries
 * the wallet pubkey it was minted for, and `load()` will refuse to
 * return a receipt bound to a different wallet — so a stolen
 * `~/.clawd/clawdrouter` directory can't be re-used on a machine with
 * a different wallet.
 *
 * File layout (mode 0600 — owner-only):
 *   ~/.clawd/clawdrouter/birth/
 *     receipt.json         (active receipt)
 *     receipt.json.bak     (previous receipt, kept for one cycle)
 *     pending.json         (in-flight challenge — used by provisioner)
 *
 * Writes go through a temp-rename so a crash mid-write can't corrupt
 * the live receipt. The vault is intentionally small and dependency-
 * free — just `node:fs/promises` + a tiny JSON codec.
 */

import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve as resolvePath } from 'node:path';
import { homedir } from 'node:os';
import { createHash, randomBytes } from 'node:crypto';
import type { BirthReceipt, BirthConfig } from './types.js';

const RECEIPT_FILENAME = 'receipt.json';
const RECEIPT_BACKUP_FILENAME = 'receipt.json.bak';
const PENDING_FILENAME = 'pending.json';

// ── Helpers ──────────────────────────────────────────────────────────

function expandHome(p: string): string {
  if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) {
    return join(homedir(), p.slice(1));
  }
  return p;
}

function resolveDir(p: string): string {
  const expanded = expandHome(p);
  return isAbsolute(expanded) ? expanded : resolvePath(process.cwd(), expanded);
}

async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
}

function shortHash(s: string): string {
  return createHash('sha256').update(s).digest('hex').slice(-4);
}

function atomicWrite(path: string, body: string, mode: number): Promise<void> {
  const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`;
  return (async () => {
    await writeFile(tmp, body, { mode });
    try {
      await rename(tmp, path);
    } catch (err) {
      // Clean up the orphaned tmp file before bubbling the error.
      try { await unlink(tmp); } catch { /* ignore */ }
      throw err;
    }
  })();
}

// ── Vault ────────────────────────────────────────────────────────────

export class BirthVault {
  readonly dir: string;
  private readonly receiptPath: string;
  private readonly backupPath: string;
  private readonly pendingPath: string;

  constructor(config: BirthConfig) {
    this.dir = resolveDir(config.vaultDir);
    this.receiptPath = join(this.dir, RECEIPT_FILENAME);
    this.backupPath = join(this.dir, RECEIPT_BACKUP_FILENAME);
    this.pendingPath = join(this.dir, PENDING_FILENAME);
  }

  /** Make sure the vault directory exists with the right permissions. */
  async init(): Promise<void> {
    await ensureDir(this.dir);
    // Tighten permissions on the directory itself in case it pre-existed.
    try {
      await (await import('node:fs/promises')).chmod(this.dir, 0o700);
    } catch { /* best-effort */ }
  }

  /** Path of the live receipt file — exposed for doctor / status. */
  path(): string {
    return this.receiptPath;
  }

  /** True when a receipt file is present on disk. */
  async exists(): Promise<boolean> {
    try {
      await stat(this.receiptPath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Load the persisted receipt, refusing to return one bound to a
   * different wallet. Returns `null` when no receipt exists.
   */
  async load(walletPublicKey: string): Promise<BirthReceipt | null> {
    let raw: string;
    try {
      raw = await readFile(this.receiptPath, 'utf-8');
    } catch {
      return null;
    }

    let parsed: BirthReceipt;
    try {
      parsed = JSON.parse(raw) as BirthReceipt;
    } catch {
      return null;
    }

    if (parsed.schema !== 1) return null;
    if (parsed.wallet !== walletPublicKey) return null;
    return parsed;
  }

  /**
   * Persist a new receipt. The current receipt is moved to
   * `receipt.json.bak` first so `clawdrouter birth reset --hard` can
   * recover it later.
   */
  async save(receipt: BirthReceipt): Promise<void> {
    await this.init();
    if (existsSync(this.receiptPath)) {
      try {
        await rename(this.receiptPath, this.backupPath);
      } catch { /* best-effort */ }
    }
    const body = JSON.stringify(receipt, null, 2);
    await atomicWrite(this.receiptPath, body, 0o600);
  }

  /**
   * Delete the live + backup receipt. The pending challenge is left
   * alone — that's the caller's decision.
   */
  async clear(): Promise<void> {
    for (const p of [this.receiptPath, this.backupPath]) {
      try { await unlink(p); } catch { /* ignore */ }
    }
  }

  /** Persist a pending challenge so concurrent runs don't double-sign. */
  async savePending(challenge: string, signature: string): Promise<void> {
    await this.init();
    const body = JSON.stringify({ challenge, signature, ts: Date.now() }, null, 2);
    await atomicWrite(this.pendingPath, body, 0o600);
  }

  /** Read + clear the pending challenge file. */
  async consumePending(): Promise<{ challenge: string; signature: string; ts: number } | null> {
    let raw: string;
    try {
      raw = await readFile(this.pendingPath, 'utf-8');
    } catch {
      return null;
    }
    try { await unlink(this.pendingPath); } catch { /* ignore */ }
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  /**
   * Verify the receipt is structurally intact and bound to the
   * given wallet pubkey. Returns the list of issues found (empty
   * list = healthy).
   */
  async verify(walletPublicKey: string): Promise<string[]> {
    const receipt = await this.load(walletPublicKey);
    if (!receipt) return ['no_receipt'];

    const issues: string[] = [];
    if (receipt.wallet !== walletPublicKey) issues.push('wallet_mismatch');
    if (!receipt.openrouterApiKey.startsWith('sk-or-')) issues.push('malformed_key');
    if (typeof receipt.openrouterKeyPrefix !== 'string') issues.push('missing_prefix');
    if (typeof receipt.openrouterKeyId !== 'string') issues.push('missing_key_id');
    if (typeof receipt.bornAt !== 'number') issues.push('missing_born_at');
    if (typeof receipt.expiresAt !== 'number') issues.push('missing_expires_at');
    if (typeof receipt.nextEligibleAt !== 'number') issues.push('missing_next_eligible');
    if (receipt.signatureTail !== shortHash(receipt.openrouterApiKey)) {
      issues.push('signature_tail_mismatch');
    }
    if (receipt.expiresAt > 0 && Date.now() > receipt.expiresAt) {
      issues.push('expired');
    }
    if (!Array.isArray(receipt.freeModels)) issues.push('missing_free_models');

    return issues;
  }
}

/** Helper — same short hash used in the receipt. */
export function receiptSignatureTail(apiKey: string): string {
  return shortHash(apiKey);
}

export { expandHome, resolveDir };
