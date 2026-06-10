/**
 * Solana data integration for Helius DAS/RPC, Birdeye market data, and Phoenix perps.
 *
 * This module is intentionally read-only. It never signs, builds, or submits
 * transactions. Trading execution belongs behind explicit live-mode approvals.
 */

const DEFAULT_SOLANA_RPC_URL = 'https://api.mainnet-beta.solana.com';
const DEFAULT_HELIUS_RPC_HOST = 'https://mainnet.helius-rpc.com/';
const DEFAULT_BIRDEYE_BASE_URL = 'https://public-api.birdeye.so';
const DEFAULT_PHOENIX_API_URL = 'https://perp-api.phoenix.trade';

const READ_BLOCKED_RPC_METHODS = new Set([
    'sendTransaction',
    'requestAirdrop',
]);

export const HELIUS_DAS_METHODS = new Set([
    'getAsset',
    'getAssetBatch',
    'getAssetProof',
    'getAssetProofBatch',
    'getAssetsByAuthority',
    'getAssetsByCreator',
    'getAssetsByGroup',
    'getAssetsByOwner',
    'getNftEditions',
    'getSignaturesForAsset',
    'getTokenAccounts',
    'searchAssets',
]);

export const PHOENIX_WS_CHANNELS = [
    'allMids',
    'exchange',
    'fundingRate',
    'orderbook',
    'traderState',
    'market',
    'trades',
    'candles',
];

export function getSolanaDataConfig(env = process.env) {
    const heliusRpcUrl = env.HELIUS_RPC_URL
        || (env.HELIUS_API_KEY ? `${DEFAULT_HELIUS_RPC_HOST}?api-key=${encodeURIComponent(env.HELIUS_API_KEY)}` : undefined)
        || env.SOLANA_RPC_URL
        || DEFAULT_SOLANA_RPC_URL;
    const phoenixApiUrl = trimTrailingSlash(env.PHOENIX_API_URL || DEFAULT_PHOENIX_API_URL);
    const phoenixWsUrl = env.PHOENIX_WS_URL || derivePhoenixWsUrl(phoenixApiUrl);

    return {
        chain: env.BIRDEYE_CHAIN || 'solana',
        solanaRpcUrl: env.SOLANA_RPC_URL || DEFAULT_SOLANA_RPC_URL,
        heliusRpcUrl,
        heliusApiKeyConfigured: !!env.HELIUS_API_KEY,
        heliusRpcConfigured: !!env.HELIUS_RPC_URL || !!env.HELIUS_API_KEY,
        birdeyeBaseUrl: trimTrailingSlash(env.BIRDEYE_BASE_URL || DEFAULT_BIRDEYE_BASE_URL),
        birdeyeApiKey: env.BIRDEYE_API_KEY || '',
        birdeyeConfigured: !!env.BIRDEYE_API_KEY,
        phoenixApiUrl,
        phoenixWsUrl,
        walletAddress: env.SOLANA_WALLET_ADDRESS || env.OPEN_CLAWD_WALLET_ADDRESS || '',
    };
}

export function getSolanaDataStatus(env = process.env) {
    const config = getSolanaDataConfig(env);
    return {
        chain: config.chain,
        helius: {
            configured: config.heliusRpcConfigured,
            apiKey: config.heliusApiKeyConfigured ? 'set' : 'not set',
            rpcUrl: maskSecretUrl(config.heliusRpcUrl),
            dasMethods: [...HELIUS_DAS_METHODS],
        },
        birdeye: {
            configured: config.birdeyeConfigured,
            baseUrl: config.birdeyeBaseUrl,
            chainHeader: config.chain,
            actions: ['trending', 'search', 'walletPortfolio', 'tokenPrice'],
        },
        phoenix: {
            restUrl: config.phoenixApiUrl,
            websocketUrl: config.phoenixWsUrl,
            websocketChannels: PHOENIX_WS_CHANNELS,
            restActions: ['markets', 'market', 'snapshot', 'candles', 'traderState', 'traderPnl'],
        },
        wallet: {
            watchAddress: config.walletAddress ? 'configured' : 'not configured',
        },
        safety: {
            readOnly: true,
            blockedRpcMethods: [...READ_BLOCKED_RPC_METHODS],
        },
    };
}

export async function executeSolanaDataAction(input = {}, env = process.env) {
    const action = input.action || 'status';
    const config = getSolanaDataConfig(env);

    switch (action) {
        case 'status':
            return ok(getSolanaDataStatus(env));
        case 'heliusRpc':
            return ok(await callHeliusRpc(config, input.method, input.params));
        case 'heliusDas':
            return ok(await callHeliusDas(config, input.method, input.params));
        case 'birdeyeTrending':
            return ok(await getBirdeyeTrending(config, input));
        case 'birdeyeSearch':
            return ok(await getBirdeyeSearch(config, input));
        case 'birdeyeWalletPortfolio':
            return ok(await getBirdeyeWalletPortfolio(config, input));
        case 'birdeyeTokenPrice':
            return ok(await getBirdeyeTokenPrice(config, input));
        case 'phoenixMarkets':
            return ok(await getPhoenix(config, '/exchange/markets'));
        case 'phoenixMarket':
            requireField(input, 'symbol');
            return ok(await getPhoenix(config, `/exchange/market/${encodeURIComponent(input.symbol)}`));
        case 'phoenixSnapshot':
            return ok(await getPhoenix(config, '/v1/exchange/snapshot'));
        case 'phoenixCandles':
            return ok(await getPhoenixCandles(config, input));
        case 'phoenixTraderState':
            requireField(input, 'authority');
            return ok(await getPhoenix(config, `/trader/${encodeURIComponent(input.authority)}/state`));
        case 'phoenixTraderPnl':
            requireField(input, 'authority');
            return ok(await getPhoenix(config, `/trader/${encodeURIComponent(input.authority)}/pnl`));
        case 'phoenixWsInfo':
            return ok(getPhoenixWsInfo(config, input));
        case 'dashboard':
            return ok(await getDashboard(config, input, env));
        default:
            throw new Error(`Unknown SolanaData action: ${action}`);
    }
}

async function getDashboard(config, input, env) {
    const symbol = input.symbol || 'SOL';
    const wallet = input.wallet || config.walletAddress;
    const data = {
        status: getSolanaDataStatus(env),
        phoenix: {
            websocket: getPhoenixWsInfo(config, { symbol, timeframe: input.timeframe || '1m' }),
        },
    };

    const tasks = [
        ['phoenixMarkets', () => getPhoenix(config, '/exchange/markets')],
        ['phoenixMarket', () => getPhoenix(config, `/exchange/market/${encodeURIComponent(symbol)}`)],
        ['phoenixSnapshot', () => getPhoenix(config, '/v1/exchange/snapshot')],
    ];

    if (config.birdeyeConfigured) {
        tasks.push(['birdeyeTrending', () => getBirdeyeTrending(config, { limit: input.limit || 10 })]);
    }
    if (wallet && config.birdeyeConfigured) {
        tasks.push(['birdeyeWalletPortfolio', () => getBirdeyeWalletPortfolio(config, { wallet })]);
    }
    if (wallet && config.heliusRpcConfigured) {
        tasks.push(['heliusAssetsByOwner', () => callHeliusDas(config, 'getAssetsByOwner', {
            ownerAddress: wallet,
            page: 1,
            limit: input.limit || 10,
        })]);
    }

    const settled = await Promise.allSettled(tasks.map(([, fn]) => fn()));
    settled.forEach((result, index) => {
        const [name] = tasks[index];
        data[name] = result.status === 'fulfilled'
            ? { ok: true, data: result.value }
            : { ok: false, error: result.reason?.message || String(result.reason) };
    });
    return data;
}

async function callHeliusDas(config, method, params = {}) {
    if (!config.heliusRpcConfigured) {
        throw new Error('HELIUS_API_KEY or HELIUS_RPC_URL is required for Helius DAS calls.');
    }
    if (!HELIUS_DAS_METHODS.has(method)) {
        throw new Error(`Unsupported Helius DAS method: ${method}`);
    }
    return callHeliusRpc(config, method, params);
}

async function callHeliusRpc(config, method, params = []) {
    requireField({ method }, 'method');
    if (READ_BLOCKED_RPC_METHODS.has(method)) {
        throw new Error(`${method} is blocked by the read-only SolanaData integration.`);
    }

    const payload = {
        jsonrpc: '2.0',
        id: inputId(),
        method,
        params: params ?? [],
    };
    return postJson(config.heliusRpcUrl, payload);
}

async function getBirdeyeTrending(config, input) {
    requireBirdeye(config);
    const limit = clampInt(input.limit, 1, 50, 20);
    const offset = clampInt(input.offset, 0, 500, 0);
    return birdeyeGet(config, `/defi/token_trending?sort_by=rank&sort_type=asc&offset=${offset}&limit=${limit}`);
}

async function getBirdeyeSearch(config, input) {
    requireBirdeye(config);
    requireField(input, 'query');
    const query = encodeURIComponent(input.query);
    return birdeyeGet(config, `/defi/v3/search?keyword=${query}`);
}

async function getBirdeyeWalletPortfolio(config, input) {
    requireBirdeye(config);
    const wallet = input.wallet || config.walletAddress;
    if (!wallet) throw new Error('wallet or SOLANA_WALLET_ADDRESS is required.');
    return birdeyeGet(config, `/v1/wallet/token_list?wallet=${encodeURIComponent(wallet)}`);
}

async function getBirdeyeTokenPrice(config, input) {
    requireBirdeye(config);
    requireField(input, 'address');
    return birdeyeGet(config, `/defi/price?address=${encodeURIComponent(input.address)}`);
}

async function getPhoenixCandles(config, input) {
    requireField(input, 'symbol');
    const params = new URLSearchParams();
    params.set('symbol', input.symbol);
    params.set('timeframe', input.timeframe || '1m');
    if (input.startTime !== undefined) params.set('startTime', String(input.startTime));
    if (input.endTime !== undefined) params.set('endTime', String(input.endTime));
    if (input.limit !== undefined) params.set('limit', String(clampInt(input.limit, 1, 1000, 100)));
    if (input.enableExternalSource !== undefined) params.set('enableExternalSource', input.enableExternalSource ? 'true' : 'false');
    return getPhoenix(config, `/candles?${params}`);
}

function getPhoenixWsInfo(config, input) {
    const symbol = input.symbol || 'SOL';
    const timeframe = input.timeframe || '1m';
    const authority = input.authority || config.walletAddress || 'wallet-pubkey';
    return {
        url: config.phoenixWsUrl,
        channels: PHOENIX_WS_CHANNELS,
        subscriptions: {
            allMids: { type: 'subscribe', subscription: { channel: 'allMids' } },
            market: { type: 'subscribe', subscription: { channel: 'market', symbol } },
            orderbook: { type: 'subscribe', subscription: { channel: 'orderbook', symbol, bypassExecutionBand: false } },
            trades: { type: 'subscribe', subscription: { channel: 'trades', symbol } },
            candles: { type: 'subscribe', subscription: { channel: 'candles', symbol, timeframe } },
            fundingRate: { type: 'subscribe', subscription: { channel: 'fundingRate', symbol } },
            traderState: { type: 'subscribe', subscription: { channel: 'traderState', authority, traderPdaIndex: 0 } },
            exchange: { type: 'subscribe', subscription: { channel: 'exchange', encoding: 'json' } },
        },
    };
}

async function getPhoenix(config, path) {
    return getJson(`${config.phoenixApiUrl}${path}`);
}

async function birdeyeGet(config, path) {
    return getJson(`${config.birdeyeBaseUrl}${path}`, {
        'X-API-KEY': config.birdeyeApiKey,
        'x-chain': config.chain,
        accept: 'application/json',
    });
}

function requireBirdeye(config) {
    if (!config.birdeyeConfigured) {
        throw new Error('BIRDEYE_API_KEY is required for Birdeye calls.');
    }
}

async function getJson(url, headers = {}) {
    const res = await fetchWithTimeout(url, { headers });
    const text = await res.text();
    const body = parseJson(text);
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${maskSecretUrl(url)}: ${extractError(body, text)}`);
    }
    return body;
}

async function postJson(url, payload, headers = {}) {
    const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
    });
    const text = await res.text();
    const body = parseJson(text);
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${maskSecretUrl(url)}: ${extractError(body, text)}`);
    }
    if (body?.error) {
        throw new Error(`RPC error: ${JSON.stringify(body.error)}`);
    }
    return body;
}

async function fetchWithTimeout(url, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timeout);
    }
}

function parseJson(text) {
    if (!text) return null;
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}

function extractError(body, text) {
    if (body && typeof body === 'object') return body.error || body.message || JSON.stringify(body).slice(0, 500);
    return String(text).slice(0, 500);
}

function requireField(input, field) {
    if (!input?.[field]) throw new Error(`${field} is required`);
}

function trimTrailingSlash(value) {
    return String(value).replace(/\/+$/, '');
}

function derivePhoenixWsUrl(apiUrl) {
    const parsed = new URL(apiUrl);
    parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    parsed.pathname = '/v1/ws';
    parsed.search = '';
    return parsed.toString();
}

function maskSecretUrl(value) {
    if (!value) return value;
    try {
        const parsed = new URL(value);
        if (parsed.searchParams.has('api-key')) parsed.searchParams.set('api-key', '***');
        if (parsed.username) parsed.username = '***';
        if (parsed.password) parsed.password = '***';
        return parsed.toString();
    } catch {
        return String(value).replace(/(api-key=)[^&\s]+/i, '$1***');
    }
}

function clampInt(value, min, max, fallback) {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function inputId() {
    return `open-clawd-${Date.now()}`;
}

function ok(data) {
    return { ok: true, data, meta: { source: 'SolanaData', readOnly: true } };
}
