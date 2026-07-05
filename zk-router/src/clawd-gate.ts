/**
 * zk-router — $CLAWD Holder Gate (Helius primary, Solana Tracker fallback)
 *
 * The router only provisions a sponsored OpenRouter key for wallets
 * that hold at least `minBalance` $CLAWD tokens. We use Helius's
 * Digital Asset Standard (DAS) API as the primary verifier and
 * fall back to the Solana Tracker JSON-RPC if Helius is down.
 *
 *   POST https://mainnet.helius-rpc.com/?api-key=...
 *   {
 *     "jsonrpc": "2.0", "id": "zk-router",
 *     "method": "getAssetsByOwner",
 *     "params": {
 *       "ownerAddress": "...",
 *       "page": 1, "limit": 1000,
 *       "displayOptions": { "showFungible": true }
 *     }
 *   }
 *
 * If the Helius endpoint is unavailable, the same call is retried
 * against `FALLBACK_RPC_URL` (Solana Tracker or a public RPC).
 * WSS is exposed for the optional /v1/gate/stream endpoint (used by
 * clients that want a live feed of $CLAWD transfers).
 */

import { Connection, PublicKey } from "@solana/web3.js";

const CLAWD_MINT = "8cHzQHUS2s2h8TzCmfqPKYiM4dSt4roa3n7MyRLApump";

export interface ClawdHolderCheck {
  ok: boolean;
  wallet: string;
  balanceUi: number;
  balanceRaw: number;
  decimals: number;
  threshold: number;
  reason: string;
  // Useful for the UI
  tokenAccounts?: number;
  latencyMs: number;
  /** Which source verified the balance ("helius" | "tracker" | "rpc"). */
  source?: "helius" | "tracker" | "rpc";
}

export interface ClawdGateConfig {
  /** Helius JSON-RPC URL (with embedded api-key). PRIMARY. */
  heliusRpcUrl: string;
  /** Solana Tracker JSON-RPC URL (with embedded api-key). FALLBACK. */
  trackerRpcUrl: string;
  /** Solana Tracker WebSocket URL (for live $CLAWD transfer streams). */
  trackerWssUrl: string;
  /** Generic fallback RPC URL (e.g. mainnet-beta.solana.com) if both above fail. */
  fallbackRpcUrl: string;
  /** Mint of the $CLAWD token. */
  mint: string;
  /** Minimum balance (UI units) required. Default: 1. */
  minBalance: number;
}

/** Build the default config from env vars. Helius is primary. */
export function defaultClawdGateConfig(): ClawdGateConfig {
  // Primary: Helius (env var carries the full URL with api-key)
  const heliusRpcUrl = process.env.HELIUS_RPC_URL
    ?? "https://mainnet.helius-rpc.com/";

  // Fallback #1: Solana Tracker (API key as query param + path for WSS)
  const trackerKey = process.env.SOLANA_TRACKER_API_KEY ?? "";
  const trackerBaseRpc = process.env.SOLANA_TRACKER_RPC_URL
    ?? "https://keen-flint-7442.secure.rpc.solanatracker.io";
  const trackerRpcUrl = trackerKey
    ? appendQuery(trackerBaseRpc, "api-key", trackerKey)
    : trackerBaseRpc;

  const trackerWssBase = process.env.SOLANA_TRACKER_WSS_URL
    ?? "wss://datastream.solanatracker.io";
  const trackerWssUrl = trackerKey
    ? appendWssSegment(trackerWssBase, trackerKey)
    : trackerWssBase;

  // Fallback #2: a generic RPC (the same Tracker URL by default; operators
  // can point this at a public RPC to keep the gate alive if both are down).
  const fallbackRpcUrl = process.env.FALLBACK_RPC_URL ?? trackerRpcUrl;

  return {
    heliusRpcUrl,
    trackerRpcUrl,
    trackerWssUrl,
    fallbackRpcUrl,
    mint: process.env.CLAWD_MINT ?? CLAWD_MINT,
    minBalance: Number(process.env.CLAWD_MIN_BALANCE ?? "1"),
  };
}

/** Append `?key=v` (or `&key=v` if `?` already in the URL). */
function appendQuery(url: string, key: string, value: string): string {
  if (!value) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

/** Append the API key as the last path segment on a WSS URL. */
function appendWssSegment(url: string, key: string): string {
  if (!key) return url;
  if (url.endsWith(key) || url.endsWith("/")) return url;
  return `${url.replace(/\/+$/, "")}/${key}`;
}

/**
 * Generic JSON-RPC POST. Returns the JSON result or throws.
 */
async function rpcCall(
  url: string,
  method: string,
  params: unknown,
  idPrefix: string,
): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: `${idPrefix}-${method}`, method, params }),
  });
  if (!res.ok) {
    throw new Error(`http ${res.status} from ${url}`);
  }
  const json = (await res.json()) as { result?: unknown; error?: { message?: string } };
  if (json.error) {
    throw new Error(`${url}: ${json.error.message ?? "unknown error"}`);
  }
  return json.result;
}

/**
 * Standard-RPC fallback. Uses `getTokenAccountsByOwner` which every
 * Solana RPC supports.
 */
async function fallbackSumClawd(
  cfg: ClawdGateConfig,
  wallet: string,
): Promise<{ balanceRaw: bigint; decimals: number; tokenAccounts: number }> {
  const conn = new Connection(cfg.fallbackRpcUrl, "confirmed");
  const owner = new PublicKey(wallet);
  const mint = new PublicKey(cfg.mint);
  const resp = await conn.getTokenAccountsByOwner(owner, { mint });
  let total = 0n;
  let decimals = 0;
  for (const { account } of resp.value) {
    const data = account.data as Buffer;
    // SPL Token account layout: amount is at byte 64 (8 bytes LE)
    const amount = data.readBigUInt64LE(64);
    total += amount;
    // Decimals are stored at byte 44 (1 byte) for SPL tokens
    decimals = data.readUInt8(44);
  }
  return { balanceRaw: total, decimals, tokenAccounts: resp.value.length };
}

/**
 * Parse a `getAssetsByOwner` DAS response and sum the balances of all
 * ATAs for `cfg.mint`.
 */
function parseDasResult(
  result: unknown,
  cfg: ClawdGateConfig,
): { balanceRaw: number; decimals: number; tokenAccounts: number } {
  const items = (result as { items?: Array<unknown> })?.items ?? [];
  let balanceRaw = 0;
  let decimals = 9;
  let tokenAccounts = 0;
  for (const item of items as Array<{
    id?: string;
    interface?: string;
    token_info?: { balance?: number; decimals?: number };
  }>) {
    if (item.id !== cfg.mint) continue;
    if (item.interface !== "FungibleToken" && item.interface !== "spl-token") continue;
    tokenAccounts += 1;
    if (item.token_info?.balance !== undefined) balanceRaw += item.token_info.balance;
    if (item.token_info?.decimals !== undefined) decimals = item.token_info.decimals;
  }
  return { balanceRaw, decimals, tokenAccounts };
}

/** Validate a Solana wallet pubkey (base58, 32 bytes). */
export function isValidWallet(pubkey: string): boolean {
  try {
    new PublicKey(pubkey);
    return true;
  } catch {
    return false;
  }
}

/**
 * Verify that `wallet` holds at least `cfg.minBalance` of $CLAWD.
 * Returns a typed result (never throws on a normal failure).
 *
 * Order:
 *   1. Helius DAS (`HELIUS_RPC_URL`)
 *   2. Solana Tracker DAS (`SOLANA_TRACKER_RPC_URL` + `SOLANA_TRACKER_API_KEY`)
 *   3. Standard RPC `getTokenAccountsByOwner` (`FALLBACK_RPC_URL`)
 */
export async function checkClawdHolder(
  wallet: string,
  cfg: ClawdGateConfig = defaultClawdGateConfig(),
): Promise<ClawdHolderCheck> {
  const started = Date.now();
  if (!isValidWallet(wallet)) {
    return {
      ok: false,
      wallet,
      balanceUi: 0,
      balanceRaw: 0,
      decimals: 0,
      threshold: cfg.minBalance,
      reason: "invalid_wallet_pubkey",
      source: "helius",
      latencyMs: Date.now() - started,
    };
  }

  const dasParams = {
    ownerAddress: wallet,
    page: 1,
    limit: 1000,
    displayOptions: { showFungible: true },
  };

  // 1. Primary: Helius DAS
  try {
    const result = await rpcCall(cfg.heliusRpcUrl, "getAssetsByOwner", dasParams, "zk-router-clawd-gate");
    const { balanceRaw, decimals, tokenAccounts } = parseDasResult(result, cfg);
    const balanceUi = balanceRaw / Math.pow(10, decimals);
    const ok = balanceUi >= cfg.minBalance;
    return {
      ok,
      wallet,
      balanceUi,
      balanceRaw,
      decimals,
      threshold: cfg.minBalance,
      reason: ok ? "ok" : `insufficient_balance (have ${balanceUi}, need ${cfg.minBalance})`,
      tokenAccounts,
      source: "helius",
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    // 2. Fallback #1: Solana Tracker DAS
    try {
      const result = await rpcCall(cfg.trackerRpcUrl, "getAssetsByOwner", dasParams, "zk-router-clawd-gate");
      const { balanceRaw, decimals, tokenAccounts } = parseDasResult(result, cfg);
      const balanceUi = balanceRaw / Math.pow(10, decimals);
      const ok = balanceUi >= cfg.minBalance;
      return {
        ok,
        wallet,
        balanceUi,
        balanceRaw,
        decimals,
        threshold: cfg.minBalance,
        reason: ok ? "ok" : `insufficient_balance (have ${balanceUi}, need ${cfg.minBalance})`,
        tokenAccounts,
        source: "tracker",
        latencyMs: Date.now() - started,
      };
    } catch (err2) {
      // 3. Fallback #2: standard RPC `getTokenAccountsByOwner`
      try {
        const { balanceRaw, decimals, tokenAccounts } = await fallbackSumClawd(cfg, wallet);
        const balanceUi = Number(balanceRaw) / Math.pow(10, decimals);
        const ok = balanceUi >= cfg.minBalance;
        return {
          ok,
          wallet,
          balanceUi,
          balanceRaw: Number(balanceRaw),
          decimals,
          threshold: cfg.minBalance,
          reason: ok ? "ok" : `insufficient_balance (have ${balanceUi}, need ${cfg.minBalance})`,
          tokenAccounts,
          source: "rpc",
          latencyMs: Date.now() - started,
        };
      } catch (err3) {
        return {
          ok: false,
          wallet,
          balanceUi: 0,
          balanceRaw: 0,
          decimals: 0,
          threshold: cfg.minBalance,
          reason:
            `helius_error: ${(err as Error).message}; ` +
            `tracker_error: ${(err2 as Error).message}; ` +
            `rpc_error: ${(err3 as Error).message}`,
          source: "rpc",
          latencyMs: Date.now() - started,
        };
      }
    }
  }
}
