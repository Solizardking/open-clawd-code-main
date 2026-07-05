/**
 * zk-router - Read-only perps data relay
 *
 * Aggregates Phoenix/Rise market data, Birdeye perps intelligence, and
 * read-only Vulcan CLI checks behind the router so browser clients never
 * receive upstream API keys.
 */

import { spawn } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  PhoenixHttpClient,
  type ApiCandle,
  type ExchangeMarketConfig,
  type MarketStatsPoint,
  type OrderbookView,
} from "@ellipsis-labs/rise";
import { joinUrl, redactUrlSecrets } from "./util/url.js";

type JsonRecord = Record<string, unknown>;

type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status?: number; error: string; retryable?: boolean };

type Settled<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

type PhoenixSymbolData = {
  orderbook?: OrderbookView;
  candles: ApiCandle[];
  stats: MarketStatsPoint[];
  errors: JsonRecord[];
};

type PhoenixContext = {
  markets: ExchangeMarketConfig[];
  marketBySymbol: Map<string, ExchangeMarketConfig>;
  bySymbol: Map<string, PhoenixSymbolData>;
  errors: JsonRecord[];
};

type BirdeyeSymbolData = {
  overview?: JsonRecord;
  openPositions: JsonRecord[];
  liquidationMap?: unknown;
  errors: JsonRecord[];
};

type PerpsConfig = {
  birdeyeApiKey?: string;
  birdeyeApiUrl: string;
  birdeyeExchange: string;
  phoenixApiUrl: string;
  phoenixWsUrl: string;
  timeoutMs: number;
  vulcanBin: string;
};

const DEFAULT_PHOENIX_API_URL = "https://perp-api.phoenix.trade";
const DEFAULT_BIRDEYE_API_URL = "https://public-api.birdeye.so";
const BACKROOM_APP_URL = "https://backroom-3d.fly.dev/";
const BACKROOM_PERPS_URL = "https://backrooms.x402.wtf/perps/overview";
const DEFAULT_SYMBOLS = ["SOL", "BTC", "ETH"];
const DEFAULT_TIMEFRAME = "15m";
const MAX_SYMBOLS = 8;

function envFirst(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== "") return value;
  }
  return undefined;
}

function envInt(defaultValue: number, ...keys: string[]): number {
  const value = envFirst(...keys);
  if (!value) return defaultValue;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

function getPerpsConfig(): PerpsConfig {
  const phoenixApiUrl = envFirst("PHOENIX_API_URL", "PHOENIX_PERP_API_URL") ?? DEFAULT_PHOENIX_API_URL;
  return {
    birdeyeApiKey: envFirst("BIRDEYE_API_KEY", "BIRD_EYE_API_KEY"),
    birdeyeApiUrl: envFirst("BIRDEYE_API_URL", "BIRD_EYE_API_URL") ?? DEFAULT_BIRDEYE_API_URL,
    birdeyeExchange: envFirst("BIRDEYE_PERP_EXCHANGE", "BIRDEYE_PERPS_EXCHANGE") ?? "hyperliquid",
    phoenixApiUrl,
    phoenixWsUrl:
      envFirst("PHOENIX_WS_URL", "PHOENIX_PERP_WS_URL") ??
      phoenixApiUrl.replace(/^http/i, "ws").replace(/\/+$/, "") + "/v1/ws",
    timeoutMs: envInt(5_000, "CLAWDROUTER_RELAY_TIMEOUT_MS", "PERPS_TIMEOUT_MS"),
    vulcanBin: envFirst("VULCAN_BIN") ?? "vulcan",
  };
}

function sanitizeText(value: unknown): string {
  const text = value instanceof Error ? value.message : String(value);
  return redactUrlSecrets(text)
    .replace(/(BIRDEYE_API_KEY|BIRD_EYE_API_KEY|HELIUS_API_KEY|VULCAN_WALLET_PASSWORD)=([^\s"']+)/gi, "$1=[redacted]")
    .replace(/(x-api-key|x-api-key:|x-api-key=)([^\s"']+)/gi, "$1[redacted]")
    .replace(/(X-API-KEY|X-API-KEY:|X-API-KEY=)([^\s"']+)/g, "$1[redacted]");
}

function jsonStringify(value: unknown): string {
  return JSON.stringify(value, (_key, item) => (typeof item === "bigint" ? item.toString() : item));
}

function sendJSON(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(jsonStringify(body));
}

function parseJson(text: string): unknown {
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

async function fetchJson<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = getPerpsConfig().timeoutMs,
): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.headers ?? {}),
      },
    });
    const text = await res.text();
    const data = parseJson(text);
    if (!res.ok) {
      const message = typeof data === "object" && data && "message" in data
        ? String((data as { message?: unknown }).message)
        : typeof data === "object" && data && "error" in data
          ? String((data as { error?: unknown }).error)
          : text || res.statusText;
      return { ok: false, status: res.status, error: sanitizeText(message), retryable: res.status >= 500 };
    }
    return { ok: true, status: res.status, data: data as T };
  } catch (err) {
    return { ok: false, error: sanitizeText(err), retryable: true };
  } finally {
    clearTimeout(timer);
  }
}

async function settled<T>(promise: Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, data: await promise };
  } catch (err) {
    return { ok: false, error: sanitizeText(err) };
  }
}

function clampInt(value: string | null, fallback: number, min: number, max: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

function parseSymbols(searchParams: URLSearchParams): string[] {
  const raw =
    searchParams.get("symbols") ??
    searchParams.get("symbol") ??
    envFirst("CLAWDROUTER_PERPS_SYMBOLS", "PERPS_SYMBOLS") ??
    DEFAULT_SYMBOLS.join(",");
  const symbols = raw
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter((item) => /^[A-Z0-9]{2,16}$/.test(item));
  return (symbols.length ? symbols : DEFAULT_SYMBOLS).slice(0, MAX_SYMBOLS);
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "bigint") return Number(value);
    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value;
  }
  return undefined;
}

function getNumber(obj: unknown, ...keys: string[]): number | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const record = obj as JsonRecord;
  return firstNumber(...keys.map((key) => record[key]));
}

function getString(obj: unknown, ...keys: string[]): string | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const record = obj as JsonRecord;
  return firstString(...keys.map((key) => record[key]));
}

function unwrapData<T = unknown>(raw: unknown): T {
  if (raw && typeof raw === "object" && "data" in raw) {
    return (raw as { data: T }).data;
  }
  return raw as T;
}

function extractArray(raw: unknown): JsonRecord[] {
  const data = unwrapData<unknown>(raw);
  if (Array.isArray(data)) return data.filter((item): item is JsonRecord => !!item && typeof item === "object");
  if (data && typeof data === "object") {
    const record = data as JsonRecord;
    for (const key of ["items", "tokens", "markets", "data", "result"]) {
      const value = record[key];
      if (Array.isArray(value)) {
        return value.filter((item): item is JsonRecord => !!item && typeof item === "object");
      }
    }
  }
  return [];
}

function extractObject(raw: unknown): JsonRecord | undefined {
  const data = unwrapData<unknown>(raw);
  return data && typeof data === "object" && !Array.isArray(data) ? data as JsonRecord : undefined;
}

async function birdeyeRequest(path: string, params: URLSearchParams): Promise<ApiResult<unknown>> {
  const cfg = getPerpsConfig();
  if (!cfg.birdeyeApiKey) {
    return { ok: false, status: 401, error: "BIRDEYE_API_KEY is not configured" };
  }

  const url = new URL(joinUrl(cfg.birdeyeApiUrl, path));
  for (const [key, value] of params.entries()) {
    if (value !== "") url.searchParams.set(key, value);
  }

  return fetchJson<unknown>(
    url.toString(),
    {
      headers: {
        "X-API-KEY": cfg.birdeyeApiKey,
        "x-perp": cfg.birdeyeExchange,
      },
    },
    cfg.timeoutMs,
  );
}

function copyQueryParams(searchParams: URLSearchParams, allowed: string[], defaults: Record<string, string> = {}): URLSearchParams {
  const out = new URLSearchParams(defaults);
  for (const key of allowed) {
    const value = searchParams.get(key);
    if (value !== null) out.set(key, value);
  }
  return out;
}

function birdeyeTokenListParams(searchParams: URLSearchParams): URLSearchParams {
  return copyQueryParams(
    searchParams,
    ["time_frame", "sort_by", "sort_type", "offset", "limit"],
    { limit: String(clampInt(searchParams.get("limit"), 10, 1, 20)) },
  );
}

function birdeyeTokenParam(searchParams: URLSearchParams, defaults: Record<string, string> = {}): URLSearchParams {
  const token = (searchParams.get("token") ?? searchParams.get("symbol") ?? defaults.token ?? "SOL").trim().toUpperCase();
  return copyQueryParams(searchParams, ["sort_by", "sort_type", "offset", "limit"], {
    ...defaults,
    token,
  });
}

async function loadPhoenixData(symbols: string[], timeframe: string, limit: number): Promise<PhoenixContext> {
  const cfg = getPerpsConfig();
  const client = new PhoenixHttpClient({
    apiUrl: cfg.phoenixApiUrl,
    timeout: cfg.timeoutMs,
    auth: false,
    rateLimitRetry: { maxRetries: 1, maxTotalWaitMs: 1_000 },
  });

  try {
    const errors: JsonRecord[] = [];
    const marketsResult = await settled(client.exchange().getMarkets());
    const markets = marketsResult.ok ? marketsResult.data : [];
    if (!marketsResult.ok) errors.push({ source: "phoenix", endpoint: "exchange.getMarkets", error: marketsResult.error });

    const marketBySymbol = new Map(markets.map((market) => [market.symbol.toUpperCase(), market]));
    const entries = await Promise.all(
      symbols.map(async (symbol) => {
        const [orderbookResult, candlesResult, statsResult] = await Promise.all([
          settled(client.orderbook().getOrderbook(symbol, { includeSplines: false })),
          settled(client.candles().getCandles(symbol, { timeframe, limit, enableExternalSource: true })),
          settled(client.markets().getMarketStatsHistory(symbol, { timeframe, limit })),
        ]);

        const symbolErrors: JsonRecord[] = [];
        if (!orderbookResult.ok) symbolErrors.push({ source: "phoenix", endpoint: "orderbook.getOrderbook", symbol, error: orderbookResult.error });
        if (!candlesResult.ok) symbolErrors.push({ source: "phoenix", endpoint: "candles.getCandles", symbol, error: candlesResult.error });
        if (!statsResult.ok) symbolErrors.push({ source: "phoenix", endpoint: "markets.getMarketStatsHistory", symbol, error: statsResult.error });

        return [
          symbol,
          {
            orderbook: orderbookResult.ok ? orderbookResult.data : undefined,
            candles: candlesResult.ok ? candlesResult.data : [],
            stats: statsResult.ok ? statsResult.data.stats : [],
            errors: symbolErrors,
          } satisfies PhoenixSymbolData,
        ] as const;
      }),
    );

    return {
      markets,
      marketBySymbol,
      bySymbol: new Map(entries),
      errors,
    };
  } finally {
    client.dispose();
  }
}

async function loadBirdeyeData(symbols: string[]): Promise<{
  tokenListRaw?: unknown;
  tokenList: JsonRecord[];
  bySymbol: Map<string, BirdeyeSymbolData>;
  errors: JsonRecord[];
}> {
  const errors: JsonRecord[] = [];
  const tokenListResult = await birdeyeRequest("/perps/v1/token/list", new URLSearchParams({
    time_frame: "all",
    sort_by: "open_interest",
    sort_type: "desc",
    limit: "20",
  }));
  if (!tokenListResult.ok) {
    errors.push({ source: "birdeye", endpoint: "token.list", error: tokenListResult.error, status: tokenListResult.status });
  }
  const tokenListRaw = tokenListResult.ok ? tokenListResult.data : undefined;
  const tokenList = tokenListResult.ok ? extractArray(tokenListResult.data) : [];

  const entries = await Promise.all(
    symbols.map(async (symbol) => {
      const overviewParams = new URLSearchParams({ token: symbol });
      const positionsParams = new URLSearchParams({
        token: symbol,
        sort_by: "position_value",
        sort_type: "desc",
        limit: "12",
      });
      const liquidationParams = new URLSearchParams({ token: symbol });

      const [overview, openPositions, liquidationMap] = await Promise.all([
        birdeyeRequest("/perps/v1/token/overview", overviewParams),
        birdeyeRequest("/perps/v1/token/open_positions", positionsParams),
        birdeyeRequest("/perps/v1/token/liquidation_map", liquidationParams),
      ]);

      const symbolErrors: JsonRecord[] = [];
      if (!overview.ok) symbolErrors.push({ source: "birdeye", endpoint: "token.overview", symbol, error: overview.error, status: overview.status });
      if (!openPositions.ok) symbolErrors.push({ source: "birdeye", endpoint: "token.open_positions", symbol, error: openPositions.error, status: openPositions.status });
      if (!liquidationMap.ok) symbolErrors.push({ source: "birdeye", endpoint: "token.liquidation_map", symbol, error: liquidationMap.error, status: liquidationMap.status });

      return [
        symbol,
        {
          overview: overview.ok ? extractObject(overview.data) : undefined,
          openPositions: openPositions.ok ? extractArray(openPositions.data) : [],
          liquidationMap: liquidationMap.ok ? unwrapData(liquidationMap.data) : undefined,
          errors: symbolErrors,
        } satisfies BirdeyeSymbolData,
      ] as const;
    }),
  );

  return {
    tokenListRaw,
    tokenList,
    bySymbol: new Map(entries),
    errors,
  };
}

function latest<T>(items: T[]): T | undefined {
  return items.length > 0 ? items[items.length - 1] : undefined;
}

function tokenMetricFor(tokenList: JsonRecord[], symbol: string): JsonRecord | undefined {
  return tokenList.find((item) => getString(item, "token", "symbol")?.toUpperCase() === symbol);
}

function orderbookMid(orderbook?: OrderbookView): number | undefined {
  if (!orderbook) return undefined;
  const topBid = orderbook.bids[0]?.[0];
  const topAsk = orderbook.asks[0]?.[0];
  return firstNumber(orderbook.mid, topBid !== undefined && topAsk !== undefined ? (topBid + topAsk) / 2 : undefined);
}

function pctFromRate(rate: number | undefined): number | undefined {
  if (rate === undefined) return undefined;
  return Math.abs(rate) > 1 ? rate : rate * 100;
}

function normalizeMarket(
  symbol: string,
  phoenix: PhoenixContext,
  birdeye: ReturnType<typeof emptyBirdeyeData>,
) {
  const ph = phoenix.bySymbol.get(symbol);
  const cfg = phoenix.marketBySymbol.get(symbol);
  const bd = birdeye.bySymbol.get(symbol);
  const tokenMetric = tokenMetricFor(birdeye.tokenList, symbol);
  const stats = latest(ph?.stats ?? []);
  const candle = latest(ph?.candles ?? []);
  const mid = orderbookMid(ph?.orderbook);
  const topBid = ph?.orderbook?.bids[0]?.[0];
  const topAsk = ph?.orderbook?.asks[0]?.[0];
  const overview = bd?.overview;

  const markPrice = firstNumber(
    getNumber(overview, "price", "mark_price", "markPrice"),
    stats?.mark_price,
    candle?.close,
    mid,
  );
  const openInterest = firstNumber(
    getNumber(overview, "open_interest", "openInterest"),
    getNumber(tokenMetric, "open_interest", "openInterest"),
    stats?.open_interest,
  );
  const fundingRatePct = pctFromRate(firstNumber(
    getNumber(tokenMetric, "funding_rate", "fundingRate", "fundingRatePct"),
    getNumber(overview, "funding_rate", "fundingRate", "fundingRatePct"),
  ));
  const longOi = getNumber(tokenMetric, "long_io", "long_open_interest", "longOpenInterest");
  const shortOi = getNumber(tokenMetric, "short_io", "short_open_interest", "shortOpenInterest");
  const positionCount = getNumber(overview, "position_count", "positionCount");
  const spread = topBid !== undefined && topAsk !== undefined ? topAsk - topBid : undefined;
  const spreadBps = spread !== undefined && mid ? (spread / mid) * 10_000 : undefined;

  return {
    symbol,
    name: cfg?.metadata?.name ?? symbol,
    logoUri: cfg?.metadata?.logoUri ?? null,
    markPrice,
    midPrice: mid,
    oraclePrice: firstNumber(stats?.spot_price, getNumber(overview, "oracle_price", "oraclePrice"), markPrice),
    fundingRatePct,
    annualizedFundingRatePct: firstNumber(getNumber(tokenMetric, "annualizedFundingRatePct", "annualized_funding_rate_pct")),
    openInterest,
    volume24hUsd: firstNumber(getNumber(tokenMetric, "volume_24h_usd", "volume24hUsd", "volume24h")),
    marketStatus: cfg?.marketStatus ?? "unknown",
    topBid,
    topAsk,
    spread,
    spreadBps,
    bids: ph?.orderbook?.bids.slice(0, 12) ?? [],
    asks: ph?.orderbook?.asks.slice(0, 12) ?? [],
    candles: ph?.candles ?? [],
    longOpenInterest: longOi,
    shortOpenInterest: shortOi,
    bias: getNumber(tokenMetric, "bias"),
    biasText: getString(tokenMetric, "bias_text", "biasText"),
    positionCount,
    liquidations: {
      long1h: getNumber(overview, "long_liquidation_1h", "longLiquidation1h"),
      short1h: getNumber(overview, "short_liquidation_1h", "shortLiquidation1h"),
      long4h: getNumber(overview, "long_liquidation_4h", "longLiquidation4h"),
      short4h: getNumber(overview, "short_liquidation_4h", "shortLiquidation4h"),
      long1d: getNumber(overview, "long_liquidation_1d", "longLiquidation1d"),
      short1d: getNumber(overview, "short_liquidation_1d", "shortLiquidation1d"),
      long7d: getNumber(overview, "long_liquidation_7d", "longLiquidation7d"),
      short7d: getNumber(overview, "short_liquidation_7d", "shortLiquidation7d"),
    },
    phoenix: {
      market: cfg,
      stats: ph?.stats ?? [],
      errors: ph?.errors ?? [],
    },
    birdeye: {
      tokenMetric,
      overview,
      openPositions: bd?.openPositions ?? [],
      liquidationMap: bd?.liquidationMap,
      errors: bd?.errors ?? [],
    },
    source: "birdeye+phoenix-rise",
    updatedAt: new Date().toISOString(),
  };
}

function emptyBirdeyeData(): {
  tokenListRaw?: unknown;
  tokenList: JsonRecord[];
  bySymbol: Map<string, BirdeyeSymbolData>;
  errors: JsonRecord[];
} {
  return { tokenList: [], bySymbol: new Map(), errors: [] };
}

async function buildPerpsOverview(searchParams: URLSearchParams): Promise<unknown> {
  const cfg = getPerpsConfig();
  const symbols = parseSymbols(searchParams);
  const timeframe = searchParams.get("timeframe") ?? DEFAULT_TIMEFRAME;
  const limit = clampInt(searchParams.get("limit"), 24, 1, 200);
  const [phoenixResult, birdeyeResult] = await Promise.all([
    settled(loadPhoenixData(symbols, timeframe, limit)),
    settled(loadBirdeyeData(symbols)),
  ]);

  const phoenix = phoenixResult.ok
    ? phoenixResult.data
    : { markets: [], marketBySymbol: new Map<string, ExchangeMarketConfig>(), bySymbol: new Map<string, PhoenixSymbolData>(), errors: [{ source: "phoenix", error: phoenixResult.error }] };
  const birdeye = birdeyeResult.ok
    ? birdeyeResult.data
    : { ...emptyBirdeyeData(), errors: [{ source: "birdeye", error: birdeyeResult.error }] };
  const markets = symbols.map((symbol) => normalizeMarket(symbol, phoenix, birdeye));

  return {
    ok: true,
    source: "birdeye+phoenix-rise+vulcan",
    symbols,
    timeframe,
    updatedAt: new Date().toISOString(),
    backroom: {
      appUrl: BACKROOM_APP_URL,
      compatibleFeedUrl: "/perps/overview",
      discoveredUpstream: BACKROOM_PERPS_URL,
    },
    realtime: {
      transport: "sse",
      streamPath: "/perps/stream",
      refreshMs: clampInt(searchParams.get("refresh_ms"), 10_000, 2_000, 60_000),
      phoenixWsUrl: redactUrlSecrets(cfg.phoenixWsUrl),
      phoenixChannels: ["market", "allMids", "fundingRate", "orderbook", "trades", "candles"],
    },
    integrations: {
      birdeye: {
        configured: !!cfg.birdeyeApiKey,
        apiUrl: redactUrlSecrets(cfg.birdeyeApiUrl),
        exchange: cfg.birdeyeExchange,
        endpoints: [
          "/perps/v1/token/list",
          "/perps/v1/token/overview",
          "/perps/v1/token/open_positions",
          "/perps/v1/token/liquidation_map",
        ],
      },
      phoenix: {
        sdk: "@ellipsis-labs/rise",
        apiUrl: redactUrlSecrets(cfg.phoenixApiUrl),
        marketCount: phoenix.markets.length,
      },
      vulcan: {
        bin: cfg.vulcanBin,
        route: "/perps/vulcan",
        liveTradingExposed: false,
      },
    },
    markets,
    tokenList: birdeye.tokenList,
    raw: searchParams.get("raw") === "1" ? { birdeyeTokenList: birdeye.tokenListRaw } : undefined,
    errors: [...phoenix.errors, ...birdeye.errors],
  };
}

function toPerpsPath(pathname: string): string {
  const path = pathname.startsWith("/v1/perps") ? pathname.slice(3) : pathname;
  if (path === "/perps" || path === "/perps/") return "/";
  return path.replace(/^\/perps/, "") || "/";
}

async function handleBirdeyeProxy(path: string, searchParams: URLSearchParams, res: ServerResponse): Promise<void> {
  const endpointMap: Record<string, { upstream: string; params: URLSearchParams }> = {
    "/token/list": { upstream: "/perps/v1/token/list", params: birdeyeTokenListParams(searchParams) },
    "/token-list": { upstream: "/perps/v1/token/list", params: birdeyeTokenListParams(searchParams) },
    "/tokens": { upstream: "/perps/v1/token/list", params: birdeyeTokenListParams(searchParams) },
    "/token/overview": { upstream: "/perps/v1/token/overview", params: birdeyeTokenParam(searchParams) },
    "/overview-token": { upstream: "/perps/v1/token/overview", params: birdeyeTokenParam(searchParams) },
    "/token/open_positions": {
      upstream: "/perps/v1/token/open_positions",
      params: birdeyeTokenParam(searchParams, {
        sort_by: searchParams.get("sort_by") ?? "open_time",
        sort_type: searchParams.get("sort_type") ?? "desc",
        limit: String(clampInt(searchParams.get("limit"), 10, 1, 50)),
      }),
    },
    "/token/open-positions": {
      upstream: "/perps/v1/token/open_positions",
      params: birdeyeTokenParam(searchParams, {
        sort_by: searchParams.get("sort_by") ?? "open_time",
        sort_type: searchParams.get("sort_type") ?? "desc",
        limit: String(clampInt(searchParams.get("limit"), 10, 1, 50)),
      }),
    },
    "/open-positions": {
      upstream: "/perps/v1/token/open_positions",
      params: birdeyeTokenParam(searchParams, {
        sort_by: searchParams.get("sort_by") ?? "open_time",
        sort_type: searchParams.get("sort_type") ?? "desc",
        limit: String(clampInt(searchParams.get("limit"), 10, 1, 50)),
      }),
    },
    "/token/liquidation_map": { upstream: "/perps/v1/token/liquidation_map", params: birdeyeTokenParam(searchParams) },
    "/token/liquidation-map": { upstream: "/perps/v1/token/liquidation_map", params: birdeyeTokenParam(searchParams) },
    "/liquidation-map": { upstream: "/perps/v1/token/liquidation_map", params: birdeyeTokenParam(searchParams) },
  };
  const mapped = endpointMap[path];
  if (!mapped) {
    sendJSON(res, 404, { ok: false, error: `Unknown Birdeye perps path: ${path}` });
    return;
  }
  const result = await birdeyeRequest(mapped.upstream, mapped.params);
  sendJSON(res, result.ok ? 200 : result.status ?? 502, result);
}

async function handlePhoenixMarkets(searchParams: URLSearchParams, res: ServerResponse): Promise<void> {
  const cfg = getPerpsConfig();
  const client = new PhoenixHttpClient({ apiUrl: cfg.phoenixApiUrl, timeout: cfg.timeoutMs, auth: false });
  try {
    const result = await settled(client.exchange().getMarkets());
    if (!result.ok) {
      sendJSON(res, 502, { ok: false, source: "phoenix-rise", error: result.error });
      return;
    }
    const symbols = parseSymbols(searchParams);
    const filtered = searchParams.has("symbols") || searchParams.has("symbol")
      ? result.data.filter((market) => symbols.includes(market.symbol.toUpperCase()))
      : result.data;
    sendJSON(res, 200, {
      ok: true,
      source: "phoenix-rise",
      apiUrl: redactUrlSecrets(cfg.phoenixApiUrl),
      markets: filtered,
      count: filtered.length,
      updatedAt: new Date().toISOString(),
    });
  } finally {
    client.dispose();
  }
}

function parseVulcanJson(stdout: string): unknown {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return trimmed;
  }
}

function runVulcan(args: string[], timeoutMs: number): Promise<ApiResult<unknown>> {
  const cfg = getPerpsConfig();
  return new Promise((resolve) => {
    const child = spawn(cfg.vulcanBin, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      resolve({ ok: false, error: "vulcan command timed out", retryable: true });
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ ok: false, error: sanitizeText(err), retryable: false });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const safeStdout = sanitizeText(stdout);
      const safeStderr = sanitizeText(stderr);
      if (code === 0) {
        resolve({ ok: true, status: 200, data: parseVulcanJson(safeStdout) });
      } else {
        resolve({
          ok: false,
          status: 502,
          error: safeStderr || safeStdout || `vulcan exited with code ${code ?? "unknown"}`,
          retryable: true,
        });
      }
    });
  });
}

async function handleVulcan(res: ServerResponse): Promise<void> {
  const cfg = getPerpsConfig();
  const [version, status, markets] = await Promise.all([
    runVulcan(["version"], cfg.timeoutMs),
    runVulcan(["status", "-o", "json"], cfg.timeoutMs),
    runVulcan(["market", "list", "-o", "json"], cfg.timeoutMs),
  ]);
  sendJSON(res, 200, {
    ok: version.ok || status.ok || markets.ok,
    source: "vulcan-cli",
    bin: cfg.vulcanBin,
    liveTradingExposed: false,
    commands: {
      version,
      status,
      markets,
    },
    updatedAt: new Date().toISOString(),
  });
}

async function handleBackroom(searchParams: URLSearchParams, res: ServerResponse): Promise<void> {
  const url = new URL(BACKROOM_PERPS_URL);
  url.searchParams.set("timeframe", searchParams.get("timeframe") ?? DEFAULT_TIMEFRAME);
  url.searchParams.set("limit", String(clampInt(searchParams.get("limit"), 24, 1, 100)));
  const symbols = searchParams.get("symbols");
  if (symbols) url.searchParams.set("symbols", symbols);
  const result = await fetchJson<unknown>(url.toString(), {}, getPerpsConfig().timeoutMs);
  sendJSON(res, result.ok ? 200 : result.status ?? 502, {
    ...result,
    source: "backrooms.x402.wtf",
    appUrl: BACKROOM_APP_URL,
  });
}

async function handlePerpsStream(req: IncomingMessage, res: ServerResponse, searchParams: URLSearchParams): Promise<void> {
  const refreshMs = clampInt(searchParams.get("refresh_ms"), 10_000, 2_000, 60_000);
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  let closed = false;
  let busy = false;

  const writeEvent = async () => {
    if (closed || busy) return;
    busy = true;
    try {
      const payload = await buildPerpsOverview(searchParams);
      if (!closed) res.write(`event: overview\ndata: ${jsonStringify(payload)}\n\n`);
    } catch (err) {
      if (!closed) res.write(`event: error\ndata: ${jsonStringify({ ok: false, error: sanitizeText(err) })}\n\n`);
    } finally {
      busy = false;
    }
  };

  await writeEvent();
  const timer = setInterval(() => {
    void writeEvent();
  }, refreshMs);
  await new Promise<void>((resolve) => {
    req.on("close", () => {
      closed = true;
      clearInterval(timer);
      resolve();
    });
  });
}

export async function handlePerpsRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url ?? "/perps", "http://localhost");
  const path = toPerpsPath(parsedUrl.pathname);

  if (path === "/" || path === "/overview" || path === "/markets/overview") {
    sendJSON(res, 200, await buildPerpsOverview(parsedUrl.searchParams));
    return;
  }

  if (path === "/stream") {
    await handlePerpsStream(req, res, parsedUrl.searchParams);
    return;
  }

  if (path === "/markets" || path === "/phoenix" || path === "/phoenix/markets") {
    await handlePhoenixMarkets(parsedUrl.searchParams, res);
    return;
  }

  if (path === "/vulcan") {
    await handleVulcan(res);
    return;
  }

  if (path === "/backroom") {
    await handleBackroom(parsedUrl.searchParams, res);
    return;
  }

  if (path.startsWith("/token") || path === "/tokens" || path === "/token-list" || path === "/open-positions" || path === "/liquidation-map") {
    await handleBirdeyeProxy(path, parsedUrl.searchParams, res);
    return;
  }

  sendJSON(res, 404, {
    ok: false,
    error: `Not found: GET ${parsedUrl.pathname}`,
    routes: [
      "/perps/overview",
      "/perps/stream",
      "/perps/markets",
      "/perps/token/list",
      "/perps/token/overview?token=SOL",
      "/perps/token/open-positions?token=SOL",
      "/perps/token/liquidation-map?token=SOL",
      "/perps/vulcan",
      "/perps/backroom",
    ],
  });
}
