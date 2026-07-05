/**
 * ClawdRouter — Birth Provisioner
 *
 * Talks to the x402.wtf control plane to mint a sponsored OpenRouter
 * key for a fresh install. The control plane is the only party that
 * can issue these keys; the local router is just a thin wallet-bound
 * client. The provisioner never logs the issued key — only the
 * `sk-or-…` prefix.
 *
 * Wire flow:
 *
 *   local router                       x402.wtf control plane
 *   ────────────                       ───────────────────────
 *   POST /api/birth/challenge ────────▶
 *                                      32-byte hex challenge
 *   ◀────────────────────────────────
 *   sign(challenge, ed25519(sk))       ← challenge, signature
 *   POST /api/birth/provision ────────▶
 *                                      verifies sig against wallet
 *                                      mints sponsored key
 *                                      persists receipt
 *   ◀────────────────────────────────
 *                                      { openrouterApiKey, … }
 *
 * The challenge step is a separate call so the control plane can rate-
 * limit independent of signature verification, and so the same
 * challenge can be cached / replayed by the client until it's
 * consumed.
 */

import { createHash, randomBytes } from 'node:crypto';
import type { HolderTier as ClawdHolderTier } from '../holder-tier.js';
import { signMessage } from '../wallet/solana.js';
import { ClawdWallet } from '../types.js';
import { joinUrl } from '../util/url.js';
import type {
  BirthProvisionError,
  BirthProvisionOk,
  BirthProvisionRequest,
  BirthProvisionResponse,
} from './types.js';

const BIRTH_VERSION = '1' as const;
const USER_AGENT = `ClawdRouter-Birth/1 (wallet=${process.platform})`;

// ── Errors ───────────────────────────────────────────────────────────

export class BirthProvisionerError extends Error {
  readonly reason: BirthProvisionError['reason'];
  readonly retryAfterSec?: number;
  readonly status?: number;

  constructor(err: BirthProvisionError, status?: number) {
    super(err.message ?? err.error);
    this.name = 'BirthProvisionerError';
    this.reason = err.reason;
    this.retryAfterSec = err.retryAfterSec;
    this.status = status;
  }
}

// ── Provisioner ──────────────────────────────────────────────────────

export interface ProvisionerOptions {
  controlPlaneUrl: string;
  network: 'solana-mainnet' | 'solana-devnet';
  timeoutMs: number;
  /** Optional override — defaults to a fresh 32-byte challenge. */
  challengeOverride?: string;
  /** Optional override — skips the challenge step (used in tests). */
  skipChallengeStep?: boolean;
  /** Optional override for `fetch` (used in tests). */
  fetchImpl?: typeof fetch;
}

export interface ProvisionerDeps {
  wallet: ClawdWallet;
  controlPlaneUrl: string;
  network: 'solana-mainnet' | 'solana-devnet';
  timeoutMs: number;
  label?: string;
  install?: BirthProvisionRequest['install'];
  fetchImpl?: typeof fetch;
  /** Optional: skip the /challenge step and use this challenge. */
  challengeOverride?: string;
}

export class BirthProvisioner {
  private readonly opts: ProvisionerOptions;

  constructor(opts: ProvisionerOptions) {
    this.opts = {
      ...opts,
      controlPlaneUrl: (opts.controlPlaneUrl ?? 'https://x402.wtf').replace(/\/+$/, ''),
    };
  }

  /**
   * Run the two-step challenge → provision flow. Returns the
   * successful response on `ok: true` and throws a
   * `BirthProvisionerError` on any failure.
   */
  async provision(deps: ProvisionerDeps): Promise<BirthProvisionOk> {
    const fetchImpl = deps.fetchImpl ?? this.opts.fetchImpl ?? fetch;

    const challenge = deps.challengeOverride
      ?? this.opts.challengeOverride
      ?? await this.requestChallenge(deps.wallet.publicKey, fetchImpl);

    // Sign the challenge with the Ed25519 secret key. The signature
    // is the proof that the install controls the wallet.
    const challengeBytes = hexToBytes(challenge);
    const signatureBytes = signMessage(challengeBytes, deps.wallet.secretKey);
    const signatureHex = bytesToHex(signatureBytes);

    const body: BirthProvisionRequest = {
      version: BIRTH_VERSION,
      wallet: deps.wallet.publicKey,
      ...(deps.label ? { label: deps.label } : {}),
      install: deps.install ?? {
        os: process.platform,
        arch: process.arch,
        node: process.version,
        zkRouter: '0.1.0',
        network: deps.network,
      },
      challenge,
      signature: signatureHex,
    };

    const url = joinUrl(this.opts.controlPlaneUrl, '/api/birth/provision');
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        'X-Clawd-Birth-Version': BIRTH_VERSION,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.opts.timeoutMs),
    });

    let json: BirthProvisionResponse;
    try {
      json = (await res.json()) as BirthProvisionResponse;
    } catch {
      throw new BirthProvisionerError(
        { ok: false, error: `provision_http_${res.status}`, reason: 'internal_error' },
        res.status,
      );
    }

    if (!json.ok) {
      throw new BirthProvisionerError(json, res.status);
    }

    // The provisioner MUST mint a key that starts with `sk-or-` and
    // has a non-zero length — anything else is malformed and would
    // silently brick the router at the next request.
    if (typeof json.openrouterApiKey !== 'string' || !json.openrouterApiKey.startsWith('sk-or-')) {
      throw new BirthProvisionerError(
        { ok: false, error: 'malformed_key', reason: 'upstream_openrouter_error' },
        502,
      );
    }

    return json;
  }

  /**
   * Step 1 of the flow — fetch a 32-byte hex challenge for the given
   * wallet. The control plane rate-limits this independently of the
   * provision step so a flood of bad-signature requests can't drain
   * the upstream OpenRouter quota.
   */
  async requestChallenge(walletPublicKey: string, fetchImpl: typeof fetch = fetch): Promise<string> {
    if (this.opts.skipChallengeStep) {
      return bytesToHex(randomBytes(32));
    }

    const url = joinUrl(this.opts.controlPlaneUrl, '/api/birth/challenge');
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        'X-Clawd-Birth-Version': BIRTH_VERSION,
      },
      body: JSON.stringify({ version: BIRTH_VERSION, wallet: walletPublicKey }),
      signal: AbortSignal.timeout(this.opts.timeoutMs),
    });

    if (!res.ok) {
      let body: BirthProvisionError | null = null;
      try { body = (await res.json()) as BirthProvisionError; } catch { /* ignore */ }
      throw new BirthProvisionerError(
        body ?? { ok: false, error: `challenge_http_${res.status}`, reason: 'internal_error' },
        res.status,
      );
    }

    const data = (await res.json()) as { challenge?: unknown };
    if (typeof data?.challenge !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(data.challenge)) {
      throw new BirthProvisionerError(
        { ok: false, error: 'malformed_challenge', reason: 'internal_error' },
        502,
      );
    }
    return data.challenge;
  }
}

// ── Wire Codec Helpers ───────────────────────────────────────────────

function bytesToHex(bytes: Uint8Array): string {
  return '0x' + Buffer.from(bytes).toString('hex');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) throw new Error('odd_hex');
  if (!/^[0-9a-fA-F]*$/.test(clean)) throw new Error('non_hex');
  return new Uint8Array(Buffer.from(clean, 'hex'));
}

/** Hash a wallet pubkey into a short, opaque install id (for logs). */
export function walletShortHash(pubkey: string): string {
  return createHash('sha256').update(pubkey).digest('hex').slice(0, 8);
}

/** Holder tier guard for the success path. */
export function normalizeBirthHolderTier(tier: unknown): ClawdHolderTier {
  if (tier === 'WHALE' || tier === 'DIAMOND' || tier === 'HOLDER' || tier === 'FREE') {
    return tier;
  }
  return 'FREE';
}
