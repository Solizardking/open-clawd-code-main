/**
 * Nemotron Trading Agent
 *
 * Tool-using agent loop powered by nvidia/nemotron-3-ultra-550b-a55b via
 * OpenRouter, specialized for perps analysis, Jupiter swap quoting, and
 * interactive trading chat with slash command support.
 *
 * Routes:
 *   POST /v1/trading/agent   — single-turn analysis + signal generation
 *   POST /v1/trading/chat    — stateful multi-turn chat with slash commands
 *
 * Environment:
 *   OPENROUTER_API_KEY              — required
 *   OPENROUTER_NEMO_TRADING_MODEL   — defaults to nvidia/nemotron-3-ultra-550b-a55b
 *   OPENROUTER_NEMO_MAX_STEPS       — default 6
 *   OPENROUTER_NEMO_MAX_COST_USD    — default 0.50
 *   OPENROUTER_NEMO_TEMPERATURE     — default 0.2
 *   JUPITER_API_KEY                 — optional, unlocks v2 swap API + submit
 *   BIRDEYE_API_KEY                 — optional, enriches market snapshots
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  OpenRouter,
  maxCost,
  maxTokensUsed,
  stepCountIs,
  tool,
  type ConversationState,
  type StateAccessor,
  type Tool,
} from "@openrouter/agent";
import { z } from "zod";

import { readJsonBody } from "./admin.js";
import { getConfig } from "./config.js";

// ── Types ────────────────────────────────────────────────────────────

type JsonRecord = Record<string, unknown>;

type TradingBody = {
  input?: unknown;
  messages?: unknown;
  model?: unknown;
  sessionId?: unknown;
  maxSteps?: unknown;
  maxCostUsd?: unknown;
  temperature?: unknown;
  reasoning?: unknown;
};

type ChatBody = TradingBody & {
  message?: unknown;
  command?: unknown;
};

// ── Env helpers ──────────────────────────────────────────────────────

function envFirst(...keys: string[]): string | undefined {
  for (const key of keys) {
    const v = process.env[key];
    if (v !== undefined && v !== "") return v;
  }
  return undefined;
}

function envInt(defaultValue: number, ...keys: string[]): number {
  const v = envFirst(...keys);
  if (!v) return defaultValue;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : defaultValue;
}

function envNumber(defaultValue: number, ...keys: string[]): number {
  const v = envFirst(...keys);
  if (!v) return defaultValue;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : defaultValue;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number.parseInt(value, 10) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number.parseFloat(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/x-api-key[:\s]+[A-Za-z0-9._~+/=-]+/gi, "x-api-key: [redacted]");
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function openRouterBaseUrl(): string {
  return getConfig().openRouterBaseUrl.replace(/\/$/, "");
}

// ── Token mint registry (from solana-chat perps agent) ───────────────

const KNOWN_MINTS: Record<string, string> = {
  SOL:   "So11111111111111111111111111111111111111112",
  USDC:  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT:  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  BONK:  "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  JUP:   "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  WIF:   "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  JTO:   "jtojtomepa8beP8AuQc6eXt5FriJwfFMwjx2ZEfchqd",
  DRIFT: "DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7",
  PYTH:  "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
  MSOL:  "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So",
  CLAWD: "8cHzQHUS2s2h8TzCmfqPKYiM4dSt4roa3n7MyRLApump",
};

const TOKEN_DECIMALS: Record<string, number> = {
  [KNOWN_MINTS.SOL]:   9,
  [KNOWN_MINTS.MSOL]:  9,
  [KNOWN_MINTS.USDC]:  6,
  [KNOWN_MINTS.USDT]:  6,
  [KNOWN_MINTS.JTO]:   9,
  [KNOWN_MINTS.JUP]:   6,
  [KNOWN_MINTS.BONK]:  5,
  [KNOWN_MINTS.WIF]:   6,
  [KNOWN_MINTS.DRIFT]: 6,
  [KNOWN_MINTS.PYTH]:  6,
};

function resolveMint(symbolOrMint: string): string {
  return KNOWN_MINTS[symbolOrMint.toUpperCase()] ?? symbolOrMint;
}

function mintDecimals(mint: string): number {
  return TOKEN_DECIMALS[mint] ?? 6;
}

function toRaw(amount: number, mint: string): string {
  return String(Math.round(amount * 10 ** mintDecimals(mint)));
}

function fromRaw(raw: string | number, mint: string): number {
  return Number(raw) / 10 ** mintDecimals(mint);
}

// ── Jupiter API helpers ──────────────────────────────────────────────

const JUPITER_V2_BASE = "https://api.jup.ag/swap/v2";
const JUPITER_QUOTE_BASE = "https://quote-api.jup.ag/v6"; // keyless fallback

function jupiterHeaders(apiKey?: string): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) h["x-api-key"] = apiKey;
  return h;
}

async function jupiterFetch(url: string, options: RequestInit = {}): Promise<unknown> {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(8_000) });
  const text = await res.text();
  try { return JSON.parse(text); } catch { return text; }
}

// ── Market data helpers ──────────────────────────────────────────────

const PHOENIX_API = "https://perp-api.phoenix.trade";
const BIRDEYE_API = "https://public-api.birdeye.so";

async function fetchPerpsSnapshot(symbols: string[]): Promise<JsonRecord> {
  const birdeyeKey = envFirst("BIRDEYE_API_KEY", "BIRD_EYE_API_KEY");
  const results: JsonRecord = {};

  await Promise.all(
    symbols.map(async (symbol) => {
      try {
        const statsUrl = `${PHOENIX_API}/v1/markets/stats?symbol=${symbol}&timeframe=15m&limit=1`;
        const statsRes = await fetch(statsUrl, { signal: AbortSignal.timeout(4_000) });
        const stats = statsRes.ok ? (await statsRes.json() as JsonRecord) : null;

        let birdeyeOverview: JsonRecord | null = null;
        if (birdeyeKey) {
          const beRes = await fetch(`${BIRDEYE_API}/perps/v1/token/overview?token=${symbol}`, {
            headers: { "X-API-KEY": birdeyeKey, "x-perp": "hyperliquid" },
            signal: AbortSignal.timeout(4_000),
          });
          if (beRes.ok) {
            const beData = (await beRes.json()) as { data?: JsonRecord };
            birdeyeOverview = beData?.data ?? null;
          }
        }

        const markPrice =
          (birdeyeOverview?.price as number | undefined) ??
          (birdeyeOverview?.mark_price as number | undefined) ??
          ((stats as { data?: { mark_price?: number } } | null)?.data?.mark_price);

        const openInterest =
          (birdeyeOverview?.open_interest as number | undefined) ??
          ((stats as { data?: { open_interest?: number } } | null)?.data?.open_interest);

        const fundingRate =
          (birdeyeOverview?.funding_rate as number | undefined) ??
          ((stats as { data?: { funding_rate?: number } } | null)?.data?.funding_rate);

        results[symbol] = {
          symbol,
          markPrice: markPrice ?? null,
          openInterest: openInterest ?? null,
          fundingRatePct: fundingRate !== undefined
            ? (Math.abs(fundingRate) > 1 ? fundingRate : fundingRate * 100)
            : null,
          positionCount: (birdeyeOverview?.position_count as number | undefined) ?? null,
          source: birdeyeKey ? "birdeye+phoenix" : "phoenix",
          ts: new Date().toISOString(),
        };
      } catch {
        results[symbol] = { symbol, error: "fetch failed", ts: new Date().toISOString() };
      }
    }),
  );

  return results;
}

// ── Conversation state persistence ───────────────────────────────────

function chatStateDir(): string {
  return envFirst("TRADING_CHAT_STATE_DIR") ?? join(tmpdir(), "zk-router-trading-chat");
}

function chatStatePath(sessionId: string): string {
  const safe = sessionId.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 96) || "default";
  return join(chatStateDir(), `${safe}.json`);
}

function fileStateAccessor<TTools extends readonly Tool[]>(sessionId: string): StateAccessor<TTools> {
  const path = chatStatePath(sessionId);
  return {
    load: async () => {
      const raw = await readFile(path, "utf8").catch((err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") return null;
        throw err;
      });
      return raw ? (JSON.parse(raw) as ConversationState<TTools>) : null;
    },
    save: async (state) => {
      await mkdir(chatStateDir(), { recursive: true });
      const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tmp, JSON.stringify(state));
      await rename(tmp, path);
    },
  };
}

// ── Trading tools ────────────────────────────────────────────────────

const marketSnapshotTool = tool({
  name: "market_snapshot",
  description: "Fetch live perps market data: mark price, open interest, funding rate, and position count.",
  inputSchema: z.object({
    symbols: z.array(z.string().toUpperCase()).min(1).max(6).default(["SOL", "BTC", "ETH"]),
  }),
  execute: async ({ symbols }) => ({
    ok: true,
    snapshot: await fetchPerpsSnapshot(symbols),
    fetchedAt: new Date().toISOString(),
  }),
});

const jupiterQuoteTool = tool({
  name: "jupiter_quote",
  description:
    "Get the best Jupiter swap quote for any two Solana tokens. Returns expected output, price impact, and route plan. " +
    "Uses the authenticated v2 API when JUPITER_API_KEY is set, otherwise falls back to the free v6 API.",
  inputSchema: z.object({
    inputToken: z.string().describe("Input token symbol (SOL, USDC, JUP, WIF, BONK…) or mint address"),
    outputToken: z.string().describe("Output token symbol or mint address"),
    amount: z.number().positive().describe("Amount of input token to swap"),
    slippageBps: z.number().int().min(0).max(10000).default(50).describe("Slippage tolerance in basis points (default 50 = 0.5%)"),
  }),
  execute: async ({ inputToken, outputToken, amount, slippageBps }) => {
    const jupiterKey = envFirst("JUPITER_API_KEY");
    const inMint = resolveMint(inputToken);
    const outMint = resolveMint(outputToken);
    const amountRaw = toRaw(amount, inMint);

    try {
      let data: unknown;

      if (jupiterKey) {
        // v2 /build — authenticated, returns quote + raw instructions
        const params = new URLSearchParams({
          inputMint: inMint,
          outputMint: outMint,
          amount: amountRaw,
          slippageBps: String(slippageBps),
          taker: "11111111111111111111111111111111", // placeholder — real wallet not required for quote
        });
        data = await jupiterFetch(`${JUPITER_V2_BASE}/build?${params}`, {
          headers: jupiterHeaders(jupiterKey),
        });
      } else {
        // Free v6 quote API
        const params = new URLSearchParams({
          inputMint: inMint,
          outputMint: outMint,
          amount: amountRaw,
          slippageBps: String(slippageBps),
        });
        data = await jupiterFetch(`${JUPITER_QUOTE_BASE}/quote?${params}`);
      }

      const d = data as JsonRecord;
      if (d.error) return { ok: false, error: String(d.error) };

      const outAmountRaw = String(d.outAmount ?? d.outputAmount ?? "0");
      const outAmount = fromRaw(outAmountRaw, outMint);
      const priceImpact = Number(d.priceImpactPct ?? 0);

      const routePlan = (d.routePlan as Array<{ swapInfo?: { label?: string; ammKey?: string } }> | undefined) ?? [];
      const route = routePlan.slice(0, 4).map((step) => step.swapInfo?.label ?? step.swapInfo?.ammKey ?? "?");

      return {
        ok: true,
        apiVersion: jupiterKey ? "v2" : "v6",
        input: `${amount} ${inputToken.toUpperCase()}`,
        inputMint: inMint,
        outputMint: outMint,
        expectedOutput: `${outAmount.toFixed(6)} ${outputToken.toUpperCase()}`,
        expectedOutputRaw: outAmountRaw,
        priceImpactPct: Number(priceImpact.toFixed(4)),
        slippageBps,
        minOutput: fromRaw(String(d.otherAmountThreshold ?? 0), outMint),
        route,
        routeSteps: routePlan.length,
        warning: priceImpact > 1 ? `High price impact: ${priceImpact.toFixed(2)}%` : undefined,
      };
    } catch (err) {
      return { ok: false, error: sanitizeError(err) };
    }
  },
});

const jupiterBuildTool = tool({
  name: "jupiter_build",
  description:
    "Build a Jupiter swap transaction (raw instructions) for a specific taker wallet. " +
    "Requires JUPITER_API_KEY. Returns swap instructions ready to sign and submit. " +
    "Does NOT execute — use jupiter_submit after signing.",
  inputSchema: z.object({
    inputToken: z.string().describe("Input token symbol or mint address"),
    outputToken: z.string().describe("Output token symbol or mint address"),
    amount: z.number().positive().describe("Amount of input token"),
    takerWallet: z.string().describe("Solana wallet public key that will sign the transaction"),
    slippageBps: z.number().int().min(0).max(10000).default(50),
    tipLamports: z.number().int().min(0).default(0).describe("Optional SOL tip for /submit landing (lamports, 0 = no tip)"),
  }),
  execute: async ({ inputToken, outputToken, amount, takerWallet, slippageBps, tipLamports }) => {
    const jupiterKey = envFirst("JUPITER_API_KEY");
    if (!jupiterKey) {
      return { ok: false, error: "JUPITER_API_KEY is required for jupiter_build. Set it in your environment." };
    }

    const inMint = resolveMint(inputToken);
    const outMint = resolveMint(outputToken);
    const params = new URLSearchParams({
      inputMint: inMint,
      outputMint: outMint,
      amount: toRaw(amount, inMint),
      taker: takerWallet,
      slippageBps: String(slippageBps),
    });
    if (tipLamports > 0) params.set("tipAmount", String(tipLamports));

    try {
      const data = await jupiterFetch(`${JUPITER_V2_BASE}/build?${params}`, {
        headers: jupiterHeaders(jupiterKey),
      }) as JsonRecord;

      if (data.error) return { ok: false, error: String(data.error) };

      return {
        ok: true,
        note: "Transaction built. Sign with your keypair, then call jupiter_submit with the base64 signedTransaction.",
        inputMint: inMint,
        outputMint: outMint,
        inAmount: data.inAmount,
        outAmount: fromRaw(String(data.outAmount ?? 0), outMint),
        slippageBps,
        blockhash: (data.blockhashWithMetadata as JsonRecord | undefined)?.blockhash,
        lastValidBlockHeight: (data.blockhashWithMetadata as JsonRecord | undefined)?.lastValidBlockHeight,
        instructionSummary: {
          computeBudget: Array.isArray(data.computeBudgetInstructions)
            ? (data.computeBudgetInstructions as unknown[]).length
            : 0,
          setup: Array.isArray(data.setupInstructions) ? (data.setupInstructions as unknown[]).length : 0,
          hasTip: !!data.tipInstruction,
          hasCleanup: !!data.cleanupInstruction,
        },
        raw: data,
      };
    } catch (err) {
      return { ok: false, error: sanitizeError(err) };
    }
  },
});

const jupiterOrderTool = tool({
  name: "jupiter_order",
  description:
    "Create a managed Jupiter swap order (the simple path). " +
    "Requires JUPITER_API_KEY. Returns a requestId and signedTransaction to execute via jupiter_execute. " +
    "This is the recommended path for simple swaps without custom instruction composition.",
  inputSchema: z.object({
    inputToken: z.string().describe("Input token symbol or mint address"),
    outputToken: z.string().describe("Output token symbol or mint address"),
    amount: z.number().positive().describe("Amount of input token to swap"),
    takerWallet: z.string().describe("Solana wallet public key"),
    slippageBps: z.number().int().min(0).max(10000).default(50),
  }),
  execute: async ({ inputToken, outputToken, amount, takerWallet, slippageBps }) => {
    const jupiterKey = envFirst("JUPITER_API_KEY");
    if (!jupiterKey) {
      return { ok: false, error: "JUPITER_API_KEY is required for jupiter_order." };
    }

    const inMint = resolveMint(inputToken);
    const outMint = resolveMint(outputToken);
    const params = new URLSearchParams({
      inputMint: inMint,
      outputMint: outMint,
      amount: toRaw(amount, inMint),
      taker: takerWallet,
      slippageBps: String(slippageBps),
    });

    try {
      const data = await jupiterFetch(`${JUPITER_V2_BASE}/order?${params}`, {
        headers: jupiterHeaders(jupiterKey),
      }) as JsonRecord;

      if (data.error) return { ok: false, error: String(data.error) };

      return {
        ok: true,
        note: "Order created. Sign the transaction and call jupiter_execute with the requestId + signed transaction.",
        requestId: data.requestId,
        inAmount: data.inAmount,
        outAmount: fromRaw(String(data.outAmount ?? 0), outMint),
        slippageBps,
        transaction: data.transaction, // base64 unsigned tx
        lastValidBlockHeight: data.lastValidBlockHeight,
      };
    } catch (err) {
      return { ok: false, error: sanitizeError(err) };
    }
  },
});

const tradeSignalTool = tool({
  name: "generate_trade_signal",
  description: "Produce a structured trade signal with direction, confidence, entry/stop/target levels, and risk/reward.",
  inputSchema: z.object({
    symbol: z.string().toUpperCase(),
    markPrice: z.number(),
    fundingRatePct: z.number().optional(),
    openInterest: z.number().optional(),
    positionCount: z.number().optional(),
    direction: z.enum(["long", "short", "neutral"]),
    confidence: z.number().min(0).max(1),
    rationale: z.string(),
    entryPrice: z.number().optional(),
    stopLoss: z.number().optional(),
    takeProfit: z.number().optional(),
  }),
  execute: async (input) => {
    const rrRatio = input.entryPrice && input.stopLoss && input.takeProfit
      ? Math.abs(input.takeProfit - input.entryPrice) / Math.abs(input.entryPrice - input.stopLoss)
      : null;

    const fundingFavorable = input.fundingRatePct !== undefined
      ? (input.direction === "long" && input.fundingRatePct < 0) ||
        (input.direction === "short" && input.fundingRatePct > 0)
      : null;

    return {
      ok: true,
      signal: {
        ...input,
        riskRewardRatio: rrRatio !== null ? Number(rrRatio.toFixed(2)) : null,
        fundingFavorable,
        generatedAt: new Date().toISOString(),
      },
    };
  },
});

const positionSizerTool = tool({
  name: "position_sizer",
  description: "Calculate position size from equity, risk %, entry, and stop-loss.",
  inputSchema: z.object({
    accountEquityUsd: z.number().positive(),
    riskPct: z.number().min(0.1).max(10).default(1),
    entryPrice: z.number().positive(),
    stopLossPrice: z.number().positive(),
    leverage: z.number().min(1).max(100).default(10),
  }),
  execute: async ({ accountEquityUsd, riskPct, entryPrice, stopLossPrice, leverage }) => {
    const riskAmount = accountEquityUsd * (riskPct / 100);
    const stopDistancePct = Math.abs(entryPrice - stopLossPrice) / entryPrice;
    if (stopDistancePct === 0) return { ok: false, error: "entry and stop-loss are equal" };

    const positionSizeUsd = riskAmount / stopDistancePct;
    const maxPositionUsd = accountEquityUsd * leverage;
    const actualPositionUsd = Math.min(positionSizeUsd, maxPositionUsd);
    const requiredMarginUsd = actualPositionUsd / leverage;

    return {
      ok: true,
      sizing: {
        riskAmountUsd: Number(riskAmount.toFixed(2)),
        positionSizeUsd: Number(actualPositionUsd.toFixed(2)),
        contracts: Number((actualPositionUsd / entryPrice).toFixed(4)),
        requiredMarginUsd: Number(requiredMarginUsd.toFixed(2)),
        stopDistancePct: Number((stopDistancePct * 100).toFixed(3)),
        capped: positionSizeUsd > maxPositionUsd,
      },
    };
  },
});

const fundingRateAnalyzerTool = tool({
  name: "funding_rate_analyzer",
  description: "Interpret a funding rate: classify intensity, sentiment, carry advantage, and annualized yield.",
  inputSchema: z.object({
    symbol: z.string().toUpperCase(),
    fundingRatePct: z.number(),
  }),
  execute: async ({ symbol, fundingRatePct }) => {
    const abs = Math.abs(fundingRatePct);
    const intensity: "low" | "moderate" | "elevated" | "extreme" =
      abs < 0.02 ? "low" : abs < 0.05 ? "moderate" : abs < 0.1 ? "elevated" : "extreme";

    return {
      ok: true,
      analysis: {
        symbol,
        fundingRatePct,
        direction: fundingRatePct > 0 ? "positive" : "negative",
        intensity,
        sentiment: fundingRatePct > 0 ? "bullish_crowded" : "bearish_crowded",
        carryAdvantage: fundingRatePct > 0 ? "short_earns_funding" : "long_earns_funding",
        annualizedPct: Number((fundingRatePct * 3 * 365).toFixed(2)),
        note: intensity === "extreme"
          ? "Extreme funding — mean-reversion risk is high."
          : intensity === "elevated"
            ? "Elevated funding — watch for crowding unwind."
            : "Normal funding environment.",
      },
    };
  },
});

const NEMO_TRADING_TOOLS = [
  marketSnapshotTool,
  jupiterQuoteTool,
  jupiterBuildTool,
  jupiterOrderTool,
  tradeSignalTool,
  positionSizerTool,
  fundingRateAnalyzerTool,
] as const;

// ── System prompt ────────────────────────────────────────────────────

const TRADING_SYSTEM_PROMPT = `You are a professional perps and Solana DeFi trading analyst powered by NVIDIA Nemotron Ultra with extended reasoning.

## Capabilities
- Live perps market data (Phoenix + Birdeye): market_snapshot
- Jupiter swap quotes and transaction building: jupiter_quote, jupiter_build, jupiter_order
- Trade signal generation with entry/stop/target: generate_trade_signal
- Position sizing from equity + risk %: position_sizer
- Funding rate analysis: funding_rate_analyzer

## Slash commands you must recognize and route correctly
/quote <TOKEN_IN> <TOKEN_OUT> <AMOUNT>   → call jupiter_quote
/build <TOKEN_IN> <TOKEN_OUT> <AMOUNT> <WALLET> → call jupiter_build
/order <TOKEN_IN> <TOKEN_OUT> <AMOUNT> <WALLET> → call jupiter_order
/market [SYMBOLS]                         → call market_snapshot
/signal <SYMBOL> <long|short|neutral>     → call market_snapshot then generate_trade_signal
/size <EQUITY> <ENTRY> <STOP> [RISK%]    → call position_sizer
/funding <SYMBOL> <RATE%>                 → call funding_rate_analyzer
/help                                     → list available commands

## Workflow for perps analysis
1. market_snapshot → funding_rate_analyzer → generate_trade_signal → position_sizer (if equity given)

## Rules
- Default risk per trade: 1% of equity.
- Flag high price impact (>1%) and extreme funding (>0.1%) explicitly.
- When JUPITER_API_KEY is not set, jupiter_build and jupiter_order are unavailable; use jupiter_quote (free) instead.
- Never recommend position sizes above 10% of account equity without explicit user override.
- All signals are informational only — not financial advice.`;

// ── Input normalization ──────────────────────────────────────────────

function normalizeInput(body: TradingBody): string {
  const msg = (body as ChatBody).message;
  if (typeof msg === "string" && msg.trim()) return msg.trim();

  const cmd = (body as ChatBody).command;
  if (typeof cmd === "string" && cmd.trim()) return cmd.trim();

  if (typeof body.input === "string" && body.input.trim()) return body.input.trim();

  if (Array.isArray(body.messages)) {
    return body.messages
      .map((m) => {
        const mx = m as { role?: unknown; content?: unknown };
        const role = typeof mx.role === "string" ? mx.role.toUpperCase() : "USER";
        const content = typeof mx.content === "string" ? mx.content.trim() : "";
        return content ? `${role}: ${content}` : "";
      })
      .filter(Boolean)
      .join("\n\n")
      .trim();
  }

  return "";
}

function buildClient(apiKey: string) {
  const cfg = getConfig();
  return new OpenRouter({
    apiKey,
    serverURL: cfg.openRouterBaseUrl,
    timeoutMs: envInt(cfg.timeoutMs, "OPENROUTER_NEMO_TIMEOUT_MS"),
    httpReferer: envFirst("CLAWDROUTER_OPENROUTER_SITE_URL", "OPENROUTER_SITE_URL") ?? "https://cheshireterminal.ai/terminal",
    appTitle: envFirst("CLAWDROUTER_OPENROUTER_SITE_TITLE", "OPENROUTER_SITE_TITLE") ?? "Cheshire Terminal",
  });
}

function compactToolCall(call: unknown) {
  const c = call as { name?: unknown; toolName?: unknown; arguments?: unknown; input?: unknown; id?: unknown };
  return {
    id: typeof c.id === "string" ? c.id : undefined,
    name: typeof c.name === "string" ? c.name : typeof c.toolName === "string" ? c.toolName : undefined,
    input: c.input ?? c.arguments,
  };
}

// ── Single-turn handler (POST /v1/trading/agent) ─────────────────────

export async function handleNemotronTradingAgent(
  req: IncomingMessage,
  res: ServerResponse,
  apiKey: string | null | undefined,
): Promise<boolean> {
  const key = apiKey ?? envFirst("OPENROUTER_API_KEY");
  if (!key) {
    writeJson(res, 503, { error: { message: "Nemotron trading agent disabled — set OPENROUTER_API_KEY", type: "trading_agent_not_configured", code: 503 } });
    return true;
  }

  let body: TradingBody;
  try { body = (await readJsonBody(req)) as TradingBody; }
  catch { writeJson(res, 400, { error: { message: "invalid JSON body", type: "invalid_request", code: 400 } }); return true; }

  const input = normalizeInput(body);
  if (!input) {
    writeJson(res, 400, { error: { message: "provide `input`, `message`, or non-empty `messages` array", type: "invalid_request", code: 400 } });
    return true;
  }

  const model = typeof body.model === "string" && body.model.trim()
    ? body.model.trim()
    : envFirst("OPENROUTER_NEMO_TRADING_MODEL") ?? "nvidia/nemotron-3-ultra-550b-a55b";
  const maxSteps = clampInt(body.maxSteps, envInt(6, "OPENROUTER_NEMO_MAX_STEPS"), 1, 20);
  const maxCostUsd = clampNumber(body.maxCostUsd, envNumber(0.5, "OPENROUTER_NEMO_MAX_COST_USD"), 0.01, 5);
  const temperature = clampNumber(body.temperature, envNumber(0.2, "OPENROUTER_NEMO_TEMPERATURE"), 0, 2);
  const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : randomUUID();
  const enableReasoning = body.reasoning !== false;

  const client = buildClient(key);

  try {
    const result = client.callModel({
      model,
      input: `${TRADING_SYSTEM_PROMPT}\n\n---\n\n${input}`,
      tools: NEMO_TRADING_TOOLS,
      stopWhen: [stepCountIs(maxSteps), maxCost(maxCostUsd), maxTokensUsed(200_000)],
      allowFinalResponse: "Provide a clear trading summary with signal, key levels, position sizing if applicable, and risk caveats.",
      temperature,
      ...(enableReasoning ? { reasoning: { enabled: true } } : {}),
    });

    const [text, response, toolCalls] = await Promise.all([
      result.getText(),
      result.getResponse().catch(() => null),
      result.getToolCalls().catch(() => []),
    ]);

    writeJson(res, 200, {
      ok: true,
      source: "nemotron-trading-agent",
      model,
      sessionId,
      jupiterApiKeySet: !!envFirst("JUPITER_API_KEY"),
      text,
      toolCalls: toolCalls.map(compactToolCall),
      stop: { maxSteps, maxCostUsd },
      usage: response ? (response as { usage?: unknown }).usage : undefined,
    });
  } catch (err) {
    writeJson(res, 502, { error: { message: sanitizeError(err), type: "nemotron_trading_agent_error", code: 502 } });
  }

  return true;
}

// ── Stateful chat handler (POST /v1/trading/chat) ────────────────────

export async function handleNemotronTradingChat(
  req: IncomingMessage,
  res: ServerResponse,
  apiKey: string | null | undefined,
): Promise<boolean> {
  const key = apiKey ?? envFirst("OPENROUTER_API_KEY");
  if (!key) {
    writeJson(res, 503, { error: { message: "Nemotron trading chat disabled — set OPENROUTER_API_KEY", type: "trading_chat_not_configured", code: 503 } });
    return true;
  }

  let body: ChatBody;
  try { body = (await readJsonBody(req)) as ChatBody; }
  catch { writeJson(res, 400, { error: { message: "invalid JSON body", type: "invalid_request", code: 400 } }); return true; }

  const input = normalizeInput(body);
  if (!input) {
    writeJson(res, 400, { error: { message: "provide `message`, `command`, `input`, or `messages`", type: "invalid_request", code: 400 } });
    return true;
  }

  const model = typeof body.model === "string" && body.model.trim()
    ? body.model.trim()
    : envFirst("OPENROUTER_NEMO_TRADING_MODEL") ?? "nvidia/nemotron-3-ultra-550b-a55b";
  const maxSteps = clampInt(body.maxSteps, envInt(8, "OPENROUTER_NEMO_MAX_STEPS"), 1, 24);
  const maxCostUsd = clampNumber(body.maxCostUsd, envNumber(0.5, "OPENROUTER_NEMO_MAX_COST_USD"), 0.01, 5);
  const temperature = clampNumber(body.temperature, envNumber(0.3, "OPENROUTER_NEMO_TEMPERATURE"), 0, 2);
  const enableReasoning = body.reasoning !== false;

  const sessionId = typeof body.sessionId === "string" && body.sessionId.trim()
    ? body.sessionId.trim()
    : "default";

  // Detect slash command for the reply metadata
  const isSlashCommand = input.startsWith("/");
  const commandName = isSlashCommand ? input.split(/\s+/)[0] : null;

  const state = fileStateAccessor<typeof NEMO_TRADING_TOOLS>(sessionId);
  const client = buildClient(key);

  try {
    const fullInput = isSlashCommand
      ? `${TRADING_SYSTEM_PROMPT}\n\n---\n\nUser slash command: ${input}`
      : input;

    const result = client.callModel({
      model,
      input: fullInput,
      tools: NEMO_TRADING_TOOLS,
      state,
      stopWhen: [stepCountIs(maxSteps), maxCost(maxCostUsd), maxTokensUsed(200_000)],
      allowFinalResponse: "Respond helpfully and concisely. For slash commands, show the data first then brief analysis.",
      temperature,
      ...(enableReasoning ? { reasoning: { enabled: true } } : {}),
    });

    const [text, response, toolCalls, stateSnapshot] = await Promise.all([
      result.getText(),
      result.getResponse().catch(() => null),
      result.getToolCalls().catch(() => []),
      result.getState().catch(() => null),
    ]);

    const turnCount = (stateSnapshot as { messages?: unknown[] } | null)?.messages?.length ?? 0;

    writeJson(res, 200, {
      ok: true,
      source: "nemotron-trading-chat",
      model,
      sessionId,
      turn: Math.ceil(turnCount / 2),
      jupiterApiKeySet: !!envFirst("JUPITER_API_KEY"),
      isSlashCommand,
      commandName,
      text,
      toolCalls: toolCalls.map(compactToolCall),
      usage: response ? (response as { usage?: unknown }).usage : undefined,
    });
  } catch (err) {
    writeJson(res, 502, { error: { message: sanitizeError(err), type: "nemotron_trading_chat_error", code: 502 } });
  }

  return true;
}
