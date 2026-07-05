/**
 * ClawdRouter — Birth Bot Types
 *
 * The "birth" event is the first time a fresh ClawdRouter install
 * successfully provisions itself with a sponsored OpenRouter key from the
 * x402.wtf control plane. The types in this file define the wire format
 * the local router uses to talk to the control plane and the on-disk
 * shape of the receipt that grants the user "free OpenRouter API at
 * birth" — i.e. without needing to bring their own OPENROUTER_API_KEY.
 *
 * Threat model summary
 * ────────────────────
 *  - The user-controlled wallet pubkey is the only stable identity we
 *    trust. A new install generates an Ed25519 keypair, persists it
 *    under `~/.clawd/clawdrouter/wallet.json`, and the pubkey is the
 *    recipient of the sponsored key.
 *  - The control plane MUST be able to verify the requester controls
 *    that pubkey. We do that with a 32-byte challenge that the local
 *    router signs with the Ed25519 secret and the control plane
 *    verifies against the pubkey.
 *  - The issued OpenRouter key is bound to the wallet pubkey server
 *    side (rate-limited, scoped, revocable) and the local router
 *    persists the issued-at + expires timestamps in a wallet-bound
 *    vault that can be wiped with `clawdrouter birth reset`.
 *  - The control plane never sees the user's secret key and the local
 *    router never logs the issued OpenRouter key (only its `sk-or-…`
 *    prefix is ever shown).
 */

import type { HolderTier as ClawdHolderTier } from '../holder-tier.js';

// ── Control-Plane Wire Format ────────────────────────────────────────

/** Request body the local router sends to `POST /api/birth/provision`. */
export interface BirthProvisionRequest {
  /** Versioned envelope — the control plane rejects unknown versions. */
  version: '1';
  /** Base58-encoded Ed25519 public key of the install's wallet. */
  wallet: string;
  /** Optional human-readable tag — surfaced in control-plane audits. */
  label?: string;
  /** Optional install metadata (OS, Node version, profile, etc.). */
  install?: {
    os?: string;
    arch?: string;
    node?: string;
    zkRouter?: string;
    profile?: string;
    network?: 'solana-mainnet' | 'solana-devnet';
  };
  /** 32-byte hex challenge the control plane asked us to sign. */
  challenge: string;
  /** Ed25519 signature of `challenge` signed with the install's wallet. */
  signature: string;
}

/** Successful response from the control plane. */
export interface BirthProvisionOk {
  ok: true;
  /** The sponsored OpenRouter key — kept only in the local vault. */
  openrouterApiKey: string;
  /** Public key prefix (`sk-or-v1-…` first 12 chars) safe to display. */
  openrouterKeyPrefix: string;
  /** Server-side key id — useful for support / revocation. */
  openrouterKeyId: string;
  /** The CLAWD tier this birth key grants the user at install time. */
  holderTier: ClawdHolderTier;
  /** Wall-clock expiry (ms since epoch). 0 = no expiry. */
  expiresAt: number;
  /** Per-minute request cap. 0 = use the install's wallet tier. */
  rateLimitPerMinute: number;
  /** Cooldown (ms) before the same wallet can ask for a new birth key. */
  cooldownMs: number;
  /** Recommended free-model fallback list (slugs). */
  freeModels: string[];
  /** A nice human message. */
  message: string;
}

/** Error response from the control plane. */
export interface BirthProvisionError {
  ok: false;
  error: string;
  /** Stable machine-readable reason. */
  reason?:
    | 'wallet_required'
    | 'challenge_required'
    | 'signature_required'
    | 'signature_invalid'
    | 'wallet_already_born'
    | 'wallet_banned'
    | 'rate_limited'
    | 'control_plane_disabled'
    | 'upstream_openrouter_error'
    | 'unsupported_version'
    | 'internal_error';
  /** Optional human message. */
  message?: string;
  /** Optional retry hint in seconds. */
  retryAfterSec?: number;
}

export type BirthProvisionResponse = BirthProvisionOk | BirthProvisionError;

// ── Local Receipt (on disk) ──────────────────────────────────────────

/** What we persist to `~/.zk-router/birth/receipt.json`. */
export interface BirthReceipt {
  /** Schema version of the on-disk receipt. */
  schema: 1;
  /** The wallet pubkey the receipt is bound to. */
  wallet: string;
  /** Sponsored OpenRouter API key — full secret, stored 0600. */
  openrouterApiKey: string;
  /** Public key prefix (`sk-or-v1-…` first 12 chars) safe to display. */
  openrouterKeyPrefix: string;
  /** Server-side key id — useful for support / revocation. */
  openrouterKeyId: string;
  /** Holder tier the birth key grants the wallet. */
  holderTier: ClawdHolderTier;
  /** When the birth happened (ms since epoch). */
  bornAt: number;
  /** Wall-clock expiry (ms since epoch). 0 = no expiry. */
  expiresAt: number;
  /** Per-minute request cap. 0 = no cap. */
  rateLimitPerMinute: number;
  /** When the wallet can ask for a new birth key (ms since epoch). */
  nextEligibleAt: number;
  /** Free-model fallback list to use if the control plane is unreachable. */
  freeModels: string[];
  /** Control plane URL that issued the receipt. */
  issuedBy: string;
  /** Optional install label. */
  label?: string;
  /** Last 4 hex chars of the wallet signature for receipt verification. */
  signatureTail: string;
}

// ── Birth Event Lifecycle ────────────────────────────────────────────

/** Outcome of `runBirth()` — what the orchestrator returned. */
export type BirthStatus =
  | { state: 'not_needed'; reason: 'env_key_set' | 'hosted_mode' | 'birth_disabled' }
  | { state: 'fresh'; receipt: BirthReceipt; message: string }
  | { state: 'reused'; receipt: BirthReceipt; age: number; message: string }
  | { state: 'renewed'; receipt: BirthReceipt; age: number; message: string }
  | { state: 'denied'; reason: string; message: string; retryAfterSec?: number }
  | { state: 'unavailable'; reason: string; message: string };

// ── Configuration ────────────────────────────────────────────────────

export interface BirthConfig {
  /** Master switch — when false the birth bot is fully off. */
  enabled: boolean;
  /** Control plane base URL. */
  controlPlaneUrl: string;
  /** Network used for the wallet signature. */
  network: 'solana-mainnet' | 'solana-devnet';
  /** Where to store the birth receipt. */
  vaultDir: string;
  /** Hard ceiling on control-plane latency. */
  timeoutMs: number;
  /** Auto-trigger birth on `clawdrouter` startup when no key is set. */
  autoTrigger: boolean;
  /** Skip the control-plane call when this env var is set. */
  honorEnvVar: boolean;
  /** Optional admin override — `clawdrouter birth reset` if set. */
  allowReset: boolean;
}

export function defaultBirthConfig(): BirthConfig {
  return {
    enabled: true,
    controlPlaneUrl: 'https://x402.wtf',
    network: 'solana-mainnet',
    vaultDir: '~/.zk-router/birth',
    timeoutMs: 8_000,
    autoTrigger: true,
    honorEnvVar: true,
    allowReset: true,
  };
}
