/**
 * DFlow spot trading integration.
 *
 * This module requests quotes, builds unsigned/signable DFlow order
 * transactions, and exposes WebSocket subscription templates. It never signs or
 * broadcasts transactions.
 */

import { WELL_KNOWN_SOLANA_TOKENS } from './jupiter-swap.mjs';

const DEV_REST_URL = 'https://dev-quote-api.dflow.net';
const PROD_REST_URL = 'https://quote-api.dflow.net';
const DEV_WS_URL = 'wss://dev-quote-api.dflow.net';
const PROD_WS_URL = 'wss://quote-api.dflow.net';
const DEV_METADATA_URL = 'https://dev-prediction-markets-api.dflow.net';
const PROD_METADATA_URL = 'https://prediction-markets-api.dflow.net';
const DEV_METADATA_WS_URL = 'wss://dev-prediction-markets-api.dflow.net/api/v1/ws';
const PROD_METADATA_WS_URL = 'wss://prediction-markets-api.dflow.net/api/v1/ws';

const OPTIONAL_ORDER_PARAMS = [
    'perLegSlippage',
    'predictionMarketSlippageBps',
    'priceImpactTolerancePct',
    'dexes',
    'excludeDexes',
    'onlyDirectRoutes',
    'maxRouteLength',
    'onlyJitRoutes',
    'forJitoBundle',
    'allowSyncExec',
    'allowAsyncExec',
    'restrictRevertMint',
    'sponsor',
    'sponsorExec',
    'destinationTokenAccount',
    'destinationWallet',
    'wrapAndUnwrapSol',
    'prioritizationFeeLamports',
    'prioritizationFeeMaxLamports',
    'computeUnitPriceMicroLamports',
    'dynamicComputeUnitLimit',
    'includeJitoSandwichMitigationAccount',
    'includeAddressLookupTables',
    'maxAccounts',
];

export function getDFlowConfig(env = process.env) {
    const hasKey = !!env.DFLOW_API_KEY;
    return {
        apiKey: env.DFLOW_API_KEY || '',
        apiKeyConfigured: hasKey,
        restUrl: trimTrailingSlash(env.DFLOW_TRADE_API_URL || (hasKey ? PROD_REST_URL : DEV_REST_URL)),
        wsUrl: trimTrailingSlash(env.DFLOW_TRADE_API_WS_URL || (hasKey ? PROD_WS_URL : DEV_WS_URL)),
        metadataUrl: trimTrailingSlash(env.DFLOW_METADATA_API_URL || (hasKey ? PROD_METADATA_URL : DEV_METADATA_URL)),
        metadataWsUrl: trimTrailingSlash(env.DFLOW_METADATA_API_WS_URL || (hasKey ? PROD_METADATA_WS_URL : DEV_METADATA_WS_URL)),
        settlementMint: env.DFLOW_SETTLEMENT_MINT || WELL_KNOWN_SOLANA_TOKENS.USDC.mint,
        walletAddress: env.DFLOW_WALLET_ADDRESS || env.SOLANA_WALLET_ADDRESS || env.OPEN_CLAWD_WALLET_ADDRESS || '',
        defaultSlippageBps: env.DFLOW_DEFAULT_SLIPPAGE_BPS || 'auto',
        defaultPriorityFee: env.DFLOW_DEFAULT_PRIORITY_FEE || 'auto',
    };
}

export function getDFlowStatus(env = process.env) {
    const config = getDFlowConfig(env);
    return {
        dflow: {
            configured: config.apiKeyConfigured,
            restUrl: config.restUrl,
            wsUrl: config.wsUrl,
            metadataUrl: config.metadataUrl,
            metadataWsUrl: config.metadataWsUrl,
            actions: ['parse', 'quote', 'order', 'orderStatus', 'priorityFees', 'tokens', 'tokensWithDecimals', 'venues', 'streamInfo'],
        },
        wallet: {
            watchAddress: config.walletAddress ? 'configured' : 'not configured',
        },
        defaults: {
            settlementMint: config.settlementMint,
            slippageBps: config.defaultSlippageBps,
            priorityFee: config.defaultPriorityFee,
        },
        streams: {
            quoteStream: `${config.wsUrl}/quote-stream`,
            bookStream: `${config.wsUrl}/book-stream`,
            priorityFeesStream: `${config.wsUrl}/priority-fees/stream`,
        },
        safety: {
            signsTransactions: false,
            sendsTransactions: false,
            apiKeyStored: false,
            reviewBeforeSigning: true,
        },
        knownSymbols: Object.keys(WELL_KNOWN_SOLANA_TOKENS).sort(),
    };
}

export async function executeDFlowSpotAction(input = {}, env = process.env) {
    const action = input.action || 'status';
    const config = getDFlowConfig(env);

    switch (action) {
        case 'status':
            return ok(getDFlowStatus(env));
        case 'parse':
            return ok(parseDFlowSpotRequest(input, config));
        case 'quote':
            return ok(await requestDFlowOrder(config, parseDFlowSpotRequest(input, config), { buildTransaction: false }));
        case 'order':
            return ok(await requestDFlowOrder(config, parseDFlowSpotRequest(input, config), { buildTransaction: true, input }));
        case 'orderStatus':
            return ok(await getOrderStatus(config, input));
        case 'priorityFees':
            return ok(await getJson(`${config.restUrl}/priority-fees`, dflowHeaders(config)));
        case 'tokens':
            return ok(await getJson(`${config.restUrl}/tokens`, dflowHeaders(config)));
        case 'tokensWithDecimals':
            return ok(await getJson(`${config.restUrl}/tokens-with-decimals`, dflowHeaders(config)));
        case 'venues':
            return ok(await getJson(`${config.restUrl}/venues`, dflowHeaders(config)));
        case 'streamInfo':
            return ok(buildStreamInfo(config, input));
        default:
            throw new Error(`Unknown DFlowSpot action: ${action}`);
    }
}

export function parseDFlowSpotRequest(input = {}, config = getDFlowConfig()) {
    if (input.text || input.prompt) {
        return parseDFlowSpotText(input.text || input.prompt, config);
    }
    return normalizeDFlowSpotParams(input, config);
}

export function parseDFlowSpotText(text, config = getDFlowConfig()) {
    const normalized = String(text || '').trim().replace(/\s+/g, ' ');
    const patterns = [
        /^swap\s+([0-9]+(?:\.[0-9]+)?)\s+([a-zA-Z0-9]{2,12})\s+(?:to|for|into)\s+([a-zA-Z0-9]{2,12})(?:\s+.*)?$/i,
        /^sell\s+([0-9]+(?:\.[0-9]+)?)\s+([a-zA-Z0-9]{2,12})\s+(?:to|for)\s+([a-zA-Z0-9]{2,12})(?:\s+.*)?$/i,
        /^spend\s+([0-9]+(?:\.[0-9]+)?)\s+([a-zA-Z0-9]{2,12})\s+(?:on|for|to\s+buy)\s+([a-zA-Z0-9]{2,12})(?:\s+.*)?$/i,
        /^buy\s+([a-zA-Z0-9]{2,12})\s+with\s+([0-9]+(?:\.[0-9]+)?)\s+([a-zA-Z0-9]{2,12})(?:\s+.*)?$/i,
    ];

    for (const pattern of patterns) {
        const match = normalized.match(pattern);
        if (!match) continue;
        if (pattern.source.startsWith('^buy')) {
            return normalizeDFlowSpotParams({
                inputSymbol: match[3],
                outputSymbol: match[1],
                amount: match[2],
                slippageBps: extractSlippageBps(normalized) ?? config.defaultSlippageBps,
                source: 'local-nl',
            }, config);
        }
        return normalizeDFlowSpotParams({
            inputSymbol: match[2],
            outputSymbol: match[3],
            amount: match[1],
            slippageBps: extractSlippageBps(normalized) ?? config.defaultSlippageBps,
            source: 'local-nl',
        }, config);
    }

    return {
        ok: false,
        error: 'Could not parse spot text. Use "swap 1 SOL to USDC" or explicit inputMint/outputMint/amount fields.',
        text: normalized,
    };
}

export function normalizeDFlowSpotParams(input = {}, config = getDFlowConfig()) {
    const inputToken = resolveToken(input.inputSymbol || input.from || input.fromSymbol || input.inputMint);
    const outputToken = resolveToken(input.outputSymbol || input.to || input.toSymbol || input.outputMint);
    const inputMint = input.inputMint || inputToken?.mint;
    const outputMint = input.outputMint || outputToken?.mint || (input.useSettlementMint ? config.settlementMint : '');
    const rawAmount = input.rawAmount || input.amountRaw;
    const amount = rawAmount || (input.amount !== undefined && inputToken?.decimals !== null && inputToken?.decimals !== undefined
        ? decimalToRaw(input.amount, inputToken.decimals)
        : input.amount);

    const missing = [];
    if (!inputMint) missing.push('inputMint or inputSymbol');
    if (!outputMint) missing.push('outputMint or outputSymbol');
    if (!amount) missing.push('amount or rawAmount');
    if ((input.inputMint && !inputToken?.symbol) && input.amount !== undefined && !rawAmount) {
        missing.push('rawAmount for custom inputMint');
    }
    if (missing.length) {
        return {
            ok: false,
            error: `Missing ${missing.join(', ')}.`,
            knownSymbols: Object.keys(WELL_KNOWN_SOLANA_TOKENS).sort(),
        };
    }

    return {
        ok: true,
        inputMint,
        outputMint,
        amount: String(amount),
        inputSymbol: inputToken?.symbol || input.inputSymbol || null,
        outputSymbol: outputToken?.symbol || input.outputSymbol || null,
        humanAmount: input.amount !== undefined ? String(input.amount) : null,
        slippageBps: normalizeSlippage(input.slippageBps ?? config.defaultSlippageBps),
        prioritizationFeeLamports: normalizePriorityFee(input.prioritizationFeeLamports ?? config.defaultPriorityFee),
        source: input.source || 'explicit',
        optionalParams: pickDefined(input, OPTIONAL_ORDER_PARAMS),
    };
}

async function requestDFlowOrder(config, params, options = {}) {
    if (!params.ok) throw new Error(params.error || 'Invalid DFlow spot params');

    const query = new URLSearchParams({
        inputMint: params.inputMint,
        outputMint: params.outputMint,
        amount: params.amount,
        slippageBps: String(params.slippageBps),
    });

    if (options.buildTransaction) {
        const userPublicKey = options.input?.userPublicKey || options.input?.wallet || config.walletAddress;
        if (!userPublicKey) {
            throw new Error('userPublicKey, wallet, or DFLOW_WALLET_ADDRESS is required to build a DFlow order transaction.');
        }
        query.set('userPublicKey', userPublicKey);
    }

    for (const [key, value] of Object.entries(params.optionalParams || {})) {
        if (key === 'prioritizationFeeLamports') continue;
        appendQueryValue(query, key, value);
    }
    if (params.prioritizationFeeLamports !== undefined) {
        query.set('prioritizationFeeLamports', String(params.prioritizationFeeLamports));
    }

    const response = await getJson(`${config.restUrl}/order?${query}`, dflowHeaders(config));
    return {
        ...response,
        parsed: params,
        unsigned: !!options.buildTransaction,
        safety: {
            signed: false,
            sent: false,
            reviewBeforeSigning: true,
            note: options.buildTransaction
                ? 'DFlow returned a base64 transaction for external wallet signing. Open Clawd did not sign or submit it.'
                : 'Quote-only request. Add userPublicKey to build a transaction after review.',
        },
    };
}

async function getOrderStatus(config, input = {}) {
    if (!input.signature) throw new Error('signature is required for orderStatus.');
    const query = new URLSearchParams({ signature: String(input.signature) });
    if (input.lastValidBlockHeight !== undefined) {
        query.set('lastValidBlockHeight', String(input.lastValidBlockHeight));
    }
    return getJson(`${config.restUrl}/order-status?${query}`, dflowHeaders(config));
}

function buildStreamInfo(config, input = {}) {
    const parsed = normalizeDFlowSpotParams({
        ...input,
        rawAmount: input.rawAmount || input.amountRaw || input.rawAmountForShape || '1',
        amount: undefined,
    }, config);
    const baseMint = input.baseMint || input.inputMint || parsed.inputMint || resolveToken(input.baseSymbol || input.inputSymbol || input.from)?.mint;
    const quoteMint = input.quoteMint || input.outputMint || parsed.outputMint || resolveToken(input.quoteSymbol || input.outputSymbol || input.to)?.mint || config.settlementMint;
    if (!baseMint || !quoteMint) {
        return {
            ok: false,
            error: 'streamInfo requires base/input and quote/output mint or known symbols.',
            knownSymbols: Object.keys(WELL_KNOWN_SOLANA_TOKENS).sort(),
        };
    }

    return {
        ok: true,
        headers: config.apiKeyConfigured ? { 'x-api-key': '<DFLOW_API_KEY>' } : {},
        quoteStream: {
            url: `${config.wsUrl}/quote-stream`,
            subscription: { op: 'subscribe', base_mint: baseMint, quote_mint: quoteMint },
            coverage: 'direct and one-hop routes',
        },
        bookStream: {
            url: `${config.wsUrl}/book-stream`,
            subscription: { op: 'subscribe', base_mint: baseMint, quote_mint: quoteMint },
            levelsPerSide: 10,
            coverage: 'direct routes only',
        },
        priorityFeesStream: {
            url: `${config.wsUrl}/priority-fees/stream`,
        },
        notes: [
            'Quote and book stream values are runtime approximations, not guaranteed execution prices.',
            'Production stream access may require DFLOW_API_KEY with stream permissions.',
        ],
    };
}

function resolveToken(value) {
    if (!value) return null;
    const raw = String(value).trim();
    const symbol = raw.toUpperCase();
    if (WELL_KNOWN_SOLANA_TOKENS[symbol]) return WELL_KNOWN_SOLANA_TOKENS[symbol];
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw)) return { symbol: null, mint: raw, decimals: null };
    return null;
}

function decimalToRaw(value, decimals) {
    const str = String(value).trim();
    if (!/^\d+(\.\d+)?$/.test(str)) throw new Error(`Invalid token amount: ${value}`);
    const [whole, fraction = ''] = str.split('.');
    if (fraction.length > decimals) throw new Error(`Amount has more than ${decimals} decimal places.`);
    return `${whole}${fraction.padEnd(decimals, '0')}`.replace(/^0+(?=\d)/, '');
}

function extractSlippageBps(text) {
    const bps = text.match(/(?:slippage|slip)\s*[:=]?\s*(\d{1,4})\s*bps/i);
    if (bps) return parseInt(bps[1], 10);
    const pct = text.match(/(?:slippage|slip)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*%/i);
    if (pct) return Math.round(parseFloat(pct[1]) * 100);
    return null;
}

function normalizeSlippage(value) {
    if (value === undefined || value === null || value === '') return 'auto';
    if (String(value).toLowerCase() === 'auto') return 'auto';
    const n = parseInt(value, 10);
    if (Number.isNaN(n) || n < 0 || n > 65535) throw new Error('slippageBps must be "auto" or an integer from 0 to 65535.');
    return n;
}

function normalizePriorityFee(value) {
    if (value === undefined || value === null || value === '') return undefined;
    const str = String(value);
    if (['auto', 'medium', 'high', 'veryHigh', 'disabled'].includes(str)) return str;
    const n = parseInt(str, 10);
    if (Number.isNaN(n) || n < 0) throw new Error('prioritizationFeeLamports must be auto, medium, high, veryHigh, disabled, or a non-negative integer.');
    return n;
}

function pickDefined(input, keys) {
    const out = {};
    for (const key of keys) {
        if (input[key] !== undefined && input[key] !== null && input[key] !== '') out[key] = input[key];
    }
    return out;
}

function appendQueryValue(query, key, value) {
    if (Array.isArray(value)) {
        for (const item of value) query.append(key, String(item));
        return;
    }
    query.set(key, String(value));
}

function dflowHeaders(config) {
    const headers = { accept: 'application/json' };
    if (config.apiKeyConfigured) headers['x-api-key'] = config.apiKey;
    return headers;
}

async function getJson(url, headers = {}) {
    const res = await fetchWithTimeout(url, { headers });
    const text = await res.text();
    const body = parseJson(text);
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${maskSecretUrl(url)}: ${extractError(body, text)}`);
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
        return null;
    }
}

function extractError(body, text) {
    if (body && typeof body === 'object') return body.error || body.message || JSON.stringify(body).slice(0, 500);
    return String(text).slice(0, 500);
}

function trimTrailingSlash(value) {
    return String(value).replace(/\/+$/, '');
}

function maskSecretUrl(value) {
    return String(value).replace(/(api-key=)[^&\s]+/i, '$1***');
}

function ok(data) {
    return { ok: true, data, meta: { source: 'DFlowSpot', unsignedOnly: true } };
}
