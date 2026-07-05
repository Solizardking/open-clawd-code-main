/**
 * ClawdRouter — Birth Orchestrator
 *
 * The single entry point every other part of the router calls when it
 * wants to know "is there a free OpenRouter key for this install?"
 *
 * Decision tree (see `runBirth`):
 *
 *   OPENROUTER_API_KEY env var set?
 *     → return `not_needed` (user brought their own key)
 *
 *   hosted / platform auth mode?
 *     → return `not_needed` (the control plane is the source of truth)
 *
 *   birth disabled (env / config)?
 *     → return `not_needed`
 *
 *   existing valid receipt on disk?
 *     → return `reused` (load the cached key, no network call)
 *
 *   control plane reachable + signs us a key?
 *     → persist receipt, return `fresh` (or `renewed` on cooldown)
 *
 *   control plane denied (rate-limit / banned)?
 *     → return `denied` (caller can surface the message)
 *
 *   control plane unreachable / timed out?
 *     → return `unavailable` (caller can still serve FREE-tier models
 *       and tell the user to set OPENROUTER_API_KEY to upgrade)
 *
 * The orchestrator NEVER throws — the caller's UX is the priority.
 */

import { createHash, randomBytes } from 'node:crypto';
import { signMessage } from '../wallet/solana.js';
import { ClawdWallet } from '../types.js';
import {
  BirthProvisioner,
  BirthProvisionerError,
  normalizeBirthHolderTier,
  walletShortHash,
} from './provisioner.js';
import { BirthVault, receiptSignatureTail } from './vault.js';
import type {
  BirthConfig,
  BirthReceipt,
  BirthStatus,
} from './types.js';

// ── Free Model Fallback ──────────────────────────────────────────────

/**
 * Curated free-tier slugs that survive a control-plane outage. These
 * are the same `:free` variants the router's openrouter mapping
 * already targets, so the user can still get answers while the
 * control plane is down. The control plane can override this list
 * in the response payload.
 */
const DEFAULT_FREE_FALLBACK = [
  'openai/gpt-oss-120b:free',
  'google/gemma-4-31b-it:free',
  'poolside/laguna-m.1:free',
  'poolside/laguna-xs.2:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3-super-120b-a12b:free',
  'nvidia/nemotron-3-nano-30b-a3b:free',
  'nvidia/llama-nemotron-rerank-vl-1b-v2:free',
  'nex-agi/nex-n2-pro:free',
  'nvidia/nemotron-3.5-content-safety:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'nousresearch/hermes-3-llama-3.1-405b:free',
  'nvidia/gpt-oss-120b:free',
  'nvidia/gpt-oss-20b:free',
  'nvidia/llama-3.1-nemotron-ultra-253b-v1:free',
  'nvidia/llama-3.3-nemotron-super-49b-v1:free',
  'nvidia/deepseek-v3-2:free',
  'nvidia/mistral-large-3-675b:free',
  'nvidia/qwen3-coder-480b:free',
  'nvidia/llama-4-maverick:free',
  'moonshotai/kimi-k2.5-instruct',
  'google/gemini-2.5-flash',
];

// ── Reasons an install can't be born ─────────────────────────────────

export interface BirthContext {
  /** The install's Solana wallet. */
  wallet: ClawdWallet;
  /** What the user already brought to the table. */
  envOpenRouterApiKey: string;
  /** `platform` auth mode is owned by the control plane, not birth. */
  authMode: 'local' | 'platform';
  /** Optional label surfaced in control-plane audits. */
  label?: string;
  /** Override for the `clawdrouter` version reported to the plane. */
  version?: string;
}

export interface BirthRunOptions {
  /** Force a renewal — bypass the receipt cache. */
  forceRenew?: boolean;
  /** Use a different fetch impl (used in tests). */
  fetchImpl?: typeof fetch;
}

// ── Orchestrator ──────────────────────────────────────────────────────

export class BirthService {
  readonly config: BirthConfig;
  readonly vault: BirthVault;

  constructor(config: BirthConfig) {
    this.config = { ...config };
    this.vault = new BirthVault(this.config);
  }

  /**
   * Where the on-disk receipt lives. Exposed for `clawdrouter doctor`
   * and the dashboard health pane.
   */
  receiptPath(): string {
    return this.vault.path();
  }

  /**
   * True if a healthy, unexpired receipt is on disk and bound to the
   * given wallet. Doesn't hit the network.
   */
  async hasLiveReceipt(walletPublicKey: string): Promise<boolean> {
    const issues = await this.vault.verify(walletPublicKey);
    return issues.length === 0;
  }

  /**
   * The "free at birth" entry point. Tries to give the user a working
   * OpenRouter key without them doing anything. The function never
   * throws — it always returns a `BirthStatus` the caller can act on.
   */
  async runBirth(ctx: BirthContext, opts: BirthRunOptions = {}): Promise<BirthStatus> {
    if (!this.config.enabled) {
      return { state: 'not_needed', reason: 'birth_disabled' };
    }

    if (this.config.honorEnvVar && ctx.envOpenRouterApiKey) {
      return { state: 'not_needed', reason: 'env_key_set' };
    }

    if (ctx.authMode === 'platform') {
      return { state: 'not_needed', reason: 'hosted_mode' };
    }

    // Make sure the vault dir exists before we touch anything.
    await this.vault.init();

    // Hot path — already-born install. The cached receipt is good
    // for as long as the control plane said it was good, and the
    // `verify()` check rejects expired / corrupted / wallet-mismatched
    // receipts so the orchestrator always re-runs the slow path when
    // the receipt can't be trusted.
    if (!opts.forceRenew) {
      const cached = await this.vault.load(ctx.wallet.publicKey);
      if (cached) {
        const issues = await this.vault.verify(ctx.wallet.publicKey);
        const live = issues.length === 0;
        if (live) {
          const age = Math.max(0, Date.now() - cached.bornAt);
          return {
            state: 'reused',
            receipt: cached,
            age,
            message: `Using birth key issued ${formatAge(age)} ago.`,
          };
        }
      }
    }

    // Cold path — call the control plane. The fetch impl can come from
    // either the per-call options (preferred) or the config (so tests
    // can inject one through `makeConfig`).
    const fetchImpl = opts.fetchImpl ?? (this.config as { fetchImpl?: typeof fetch }).fetchImpl;
    const provisioner = new BirthProvisioner({
      controlPlaneUrl: this.config.controlPlaneUrl,
      network: this.config.network,
      timeoutMs: this.config.timeoutMs,
      fetchImpl,
    });

    let response;
    try {
      response = await provisioner.provision({
        wallet: ctx.wallet,
        controlPlaneUrl: this.config.controlPlaneUrl,
        network: this.config.network,
        timeoutMs: this.config.timeoutMs,
        label: ctx.label,
        install: {
          os: process.platform,
          arch: process.arch,
          node: process.version,
          zkRouter: ctx.version ?? '0.1.0',
        },
        fetchImpl,
      });
    } catch (err) {
      return this.handleProvisionFailure(err);
    }

    const now = Date.now();
    const expiresAt = response.expiresAt > 0 ? response.expiresAt : 0;
    const nextEligibleAt = response.cooldownMs > 0 ? now + response.cooldownMs : 0;

    const receipt: BirthReceipt = {
      schema: 1,
      wallet: ctx.wallet.publicKey,
      openrouterApiKey: response.openrouterApiKey,
      openrouterKeyPrefix: response.openrouterKeyPrefix,
      openrouterKeyId: response.openrouterKeyId,
      holderTier: normalizeBirthHolderTier(response.holderTier),
      bornAt: now,
      expiresAt,
      rateLimitPerMinute: response.rateLimitPerMinute,
      nextEligibleAt,
      freeModels: response.freeModels?.length ? response.freeModels : DEFAULT_FREE_FALLBACK,
      issuedBy: this.config.controlPlaneUrl,
      ...(ctx.label ? { label: ctx.label } : {}),
      signatureTail: receiptSignatureTail(response.openrouterApiKey),
    };

    await this.vault.save(receipt);

    return {
      state: opts.forceRenew ? 'renewed' : 'fresh',
      receipt,
      age: 0,
      message: response.message ?? 'Welcome to ClawdRouter — your birth key is live.',
    };
  }

  /** Pretty-print the current birth status. */
  async describeStatus(walletPublicKey: string): Promise<BirthStatus> {
    const cached = await this.vault.load(walletPublicKey);
    if (!cached) {
      return {
        state: 'unavailable',
        reason: 'no_receipt',
        message: 'No birth receipt on disk. Run `clawdrouter birth` to provision one.',
      };
    }
    const issues = await this.vault.verify(walletPublicKey);
    if (issues.length > 0) {
      return {
        state: 'unavailable',
        reason: issues.join(','),
        message: `Birth receipt is not healthy: ${issues.join(', ')}`,
      };
    }
    const age = Math.max(0, Date.now() - cached.bornAt);
    return {
      state: 'reused',
      receipt: cached,
      age,
      message: `Healthy birth receipt, age ${formatAge(age)}.`,
    };
  }

  /** Wipe the local receipt — used by `clawdrouter birth reset`. */
  async reset(): Promise<void> {
    await this.vault.clear();
  }

  // ── Internals ───────────────────────────────────────────────────

  private handleProvisionFailure(err: unknown): BirthStatus {
    if (err instanceof BirthProvisionerError) {
      const reason = err.reason ?? 'internal_error';
      return {
        state: 'denied',
        reason,
        message: err.message,
        ...(err.retryAfterSec != null ? { retryAfterSec: err.retryAfterSec } : {}),
      };
    }

    const message = err instanceof Error ? err.message : String(err);
    // Network / DNS / timeout / fetch failed — control plane was
    // unreachable, not a denial. Caller can keep serving free models
    // and tell the user to set OPENROUTER_API_KEY to upgrade.
    if (/abort|timeout|fetch failed|econnrefused|enotfound|eai_again/i.test(message)) {
      return {
        state: 'unavailable',
        reason: 'control_plane_unreachable',
        message: `Birth control plane unreachable: ${message}`,
      };
    }
    return {
      state: 'unavailable',
      reason: 'unknown_error',
      message: `Birth provisioner error: ${message}`,
    };
  }
}

// ── Helpers ──────────────────────────────────────────────────────────

export function formatAge(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  if (ms < 86_400_000) return `${Math.round(ms / 3_600_000)}h`;
  return `${Math.round(ms / 86_400_000)}d`;
}

/** Convenience — used by `clawdrouter birth` to get a real key. */
export async function provisionBirthKey(
  ctx: BirthContext,
  config: BirthConfig,
  opts: BirthRunOptions = {},
): Promise<BirthStatus> {
  const svc = new BirthService(config);
  return svc.runBirth(ctx, opts);
}

/** Free-model fallback list, exported for `clawdrouter doctor`. */
export function getDefaultFreeFallback(): string[] {
  return [...DEFAULT_FREE_FALLBACK];
}

/** Build a fresh 32-byte challenge locally — used in tests. */
export function generateLocalChallenge(): string {
  return '0x' + Buffer.from(randomBytes(32)).toString('hex');
}

/** Sign a 32-byte hex challenge with the wallet's Ed25519 secret. */
export function signChallenge(wallet: ClawdWallet, challenge: string): string {
  const clean = challenge.startsWith('0x') ? challenge.slice(2) : challenge;
  if (clean.length !== 64) throw new Error('challenge_must_be_32_bytes');
  return '0x' + Buffer.from(signMessage(new Uint8Array(Buffer.from(clean, 'hex')), wallet.secretKey)).toString('hex');
}

/** Short install id for log lines. */
export function installId(pubkey: string): string {
  return walletShortHash(pubkey);
}

export { BirthProvisioner, BirthProvisionerError, BirthVault, receiptSignatureTail };
export type { BirthConfig, BirthReceipt, BirthStatus } from './types.js';

// Keep `createHash` referenced so tree-shakers don't drop the import
// when downstream files only import the value side-effect of helpers.
export const _hash_marker = createHash;
