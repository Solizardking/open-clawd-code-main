/**
 * Jupiter swap integration.
 *
 * This module quotes and builds unsigned swap transactions only. It never signs
 * or sends transactions. Signing is intentionally left to explicit wallet/CLI
 * flows such as `jup sign --tx ...` after a human reviews the preview.
 */

const DEFAULT_JUPITER_BASE_URL = 'https://api.jup.ag';
const DEFAULT_XAI_BASE_URL = 'https://api.x.ai/v1';
const DEFAULT_XAI_MODEL = 'grok-4.20-non-reasoning';

export const WELL_KNOWN_SOLANA_TOKENS = {
    SOL: { symbol: 'SOL', mint: 'So11111111111111111111111111111111111111112', decimals: 9 },
    WSOL: { symbol: 'WSOL', mint: 'So11111111111111111111111111111111111111112', decimals: 9 },
    USDC: { symbol: 'USDC', mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', decimals: 6 },
    USDT: { symbol: 'USDT', mint: 'Es9vMFrzaCERmJfrF4H2FYD4BhNd1yJbQ6ZbjK2n4BJ9', decimals: 6 },
    JUP: { symbol: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', decimals: 6 },
    WIF: { symbol: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzL352QgaQeUF9', decimals: 6 },
    PYTH: { symbol: 'PYTH', mint: 'HZ1JovNiVvGrGNiiYvEozEVgLf9zqW2gG1k5WjEWAx3v', decimals: 6 },
    JITO: { symbol: 'JTO', mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', decimals: 9 },
    JTO: { symbol: 'JTO', mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', decimals: 9 },
};

export function getJupiterSwapConfig(env = process.env) {
    return {
        baseUrl: trimTrailingSlash(env.JUPITER_BASE_URL || DEFAULT_JUPITER_BASE_URL),
        apiKey: env.JUPITER_API_KEY || '',
        apiKeyConfigured: !!env.JUPITER_API_KEY,
        walletAddress: env.JUPITER_WALLET_ADDRESS || env.SOLANA_WALLET_ADDRESS || env.OPEN_CLAWD_WALLET_ADDRESS || '',
        defaultSlippageBps: clampInt(env.JUPITER_DEFAULT_SLIPPAGE_BPS, 1, 5000, 50),
        xaiApiKeyConfigured: !!(env.XAI_API_KEY || env.GROK_API_KEY),
        xaiBaseUrl: trimTrailingSlash(env.XAI_BASE_URL || env.GROK_BASE_URL || DEFAULT_XAI_BASE_URL),
        xaiModel: env.JUPITER_NL_MODEL || env.XAI_MODEL || env.GROK_MODEL || DEFAULT_XAI_MODEL,
    };
}

export function getJupiterSwapStatus(env = process.env) {
    const config = getJupiterSwapConfig(env);
    return {
        jupiter: {
            configured: config.apiKeyConfigured,
            baseUrl: config.baseUrl,
            actions: ['parse', 'quote', 'build', 'preview'],
        },
        wallet: {
            watchAddress: config.walletAddress ? 'configured' : 'not configured',
        },
        naturalLanguage: {
            localParser: true,
            xaiConfigured: config.xaiApiKeyConfigured,
            model: config.xaiModel,
        },
        defaults: {
            slippageBps: config.defaultSlippageBps,
        },
        safety: {
            previewFirst: true,
            signsTransactions: false,
            sendsTransactions: false,
            liveExecution: false,
        },
        knownSymbols: Object.keys(WELL_KNOWN_SOLANA_TOKENS).sort(),
    };
}

export async function executeJupiterSwapAction(input = {}, env = process.env) {
    const action = input.action || 'status';
    const config = getJupiterSwapConfig(env);

    switch (action) {
        case 'status':
            return ok(getJupiterSwapStatus(env));
        case 'parse':
            return ok(await parseSwapRequest(input, config, env));
        case 'quote':
            return ok(await getSwapQuote(config, normalizeSwapParams(input, config)));
        case 'build':
            return ok(await buildSwapTransaction(config, input));
        case 'preview':
            return ok(await previewSwap(config, input, env));
        default:
            throw new Error(`Unknown JupiterSwap action: ${action}`);
    }
}

export async function parseSwapRequest(input = {}, config = getJupiterSwapConfig(), env = process.env) {
    if (!input.text && !input.prompt) {
        return normalizeSwapParams(input, config);
    }

    const text = String(input.text || input.prompt).trim();
    const local = parseSwapText(text, config);
    if (local.ok || !input.useAi) return local;

    if (!config.xaiApiKeyConfigured) {
        return {
            ok: false,
            error: local.error,
            needs: ['Set XAI_API_KEY or GROK_API_KEY, or use explicit from/to/amount fields.'],
        };
    }

    return parseSwapTextWithXai(text, config, env);
}

export function parseSwapText(text, config = getJupiterSwapConfig()) {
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
            return normalizeSwapParams({
                inputSymbol: match[3],
                outputSymbol: match[1],
                amount: match[2],
                slippageBps: extractSlippageBps(normalized) || config.defaultSlippageBps,
                source: 'local-nl',
            }, config);
        }
        return normalizeSwapParams({
            inputSymbol: match[2],
            outputSymbol: match[3],
            amount: match[1],
            slippageBps: extractSlippageBps(normalized) || config.defaultSlippageBps,
            source: 'local-nl',
        }, config);
    }

    return {
        ok: false,
        error: 'Could not parse swap text. Use "swap 1 SOL to USDC" or explicit inputMint/outputMint/amount fields.',
        text: normalized,
    };
}

export function normalizeSwapParams(input = {}, config = getJupiterSwapConfig()) {
    const inputToken = resolveToken(input.inputSymbol || input.from || input.fromSymbol || input.inputMint);
    const outputToken = resolveToken(input.outputSymbol || input.to || input.toSymbol || input.outputMint);
    const inputMint = input.inputMint || inputToken?.mint;
    const outputMint = input.outputMint || outputToken?.mint;
    const amount = input.rawAmount || input.amountRaw || (input.amount !== undefined && inputToken?.decimals !== null && inputToken?.decimals !== undefined
        ? decimalToRaw(input.amount, inputToken.decimals)
        : input.amount);

    const missing = [];
    if (!inputMint) missing.push('inputMint or inputSymbol');
    if (!outputMint) missing.push('outputMint or outputSymbol');
    if (!amount) missing.push('amount or rawAmount');
    if ((input.inputMint && !inputToken?.symbol) && input.amount !== undefined && !input.rawAmount && !input.amountRaw) {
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
        inAmount: String(amount),
        inputSymbol: inputToken?.symbol || input.inputSymbol || null,
        outputSymbol: outputToken?.symbol || input.outputSymbol || null,
        humanAmount: input.amount !== undefined ? String(input.amount) : null,
        slippageBps: clampInt(input.slippageBps, 1, 5000, config.defaultSlippageBps),
        restrictIntermediateTokens: input.restrictIntermediateTokens !== false,
        onlyDirectRoutes: !!input.onlyDirectRoutes,
        asLegacyTransaction: !!input.asLegacyTransaction,
        swapMode: input.swapMode || 'ExactIn',
        source: input.source || 'explicit',
    };
}

async function previewSwap(config, input, env) {
    const parsed = await parseSwapRequest(input, config, env);
    if (!parsed.ok) return parsed;

    const quote = await getSwapQuote(config, parsed);
    const preview = {
        parsed,
        quote,
        nextSteps: [
            'Review the quote, priceImpactPct, routePlan, and otherAmountThreshold.',
            'To build an unsigned transaction, call JupiterSwap action=build with the same fields and userPublicKey.',
            'To sign outside Open Clawd, use the returned transaction with: jup sign --tx <base64-transaction>.',
        ],
    };

    if (input.userPublicKey || config.walletAddress) {
        preview.unsignedTransaction = await buildSwapTransaction(config, {
            ...parsed,
            quoteResponse: quote,
            userPublicKey: input.userPublicKey || config.walletAddress,
        });
    }
    return preview;
}

async function getSwapQuote(config, params) {
    requireJupiter(config);
    if (!params.ok) throw new Error(params.error || 'Invalid swap params');

    const query = new URLSearchParams();
    query.set('inputMint', params.inputMint);
    query.set('outputMint', params.outputMint);
    query.set('amount', params.inAmount);
    query.set('slippageBps', String(params.slippageBps));
    query.set('restrictIntermediateTokens', params.restrictIntermediateTokens ? 'true' : 'false');
    query.set('swapMode', params.swapMode);
    query.set('instructionVersion', 'V2');
    if (params.onlyDirectRoutes) query.set('onlyDirectRoutes', 'true');
    if (params.asLegacyTransaction) query.set('asLegacyTransaction', 'true');

    return getJson(`${config.baseUrl}/swap/v1/quote?${query}`, jupiterHeaders(config));
}

async function buildSwapTransaction(config, input) {
    requireJupiter(config);
    const userPublicKey = input.userPublicKey || input.wallet || config.walletAddress;
    if (!userPublicKey) throw new Error('userPublicKey, wallet, or JUPITER_WALLET_ADDRESS is required to build a swap transaction.');

    let quoteResponse = input.quoteResponse;
    if (!quoteResponse) {
        const params = normalizeSwapParams(input, config);
        quoteResponse = await getSwapQuote(config, params);
    }

    const body = {
        quoteResponse,
        userPublicKey,
        dynamicComputeUnitLimit: input.dynamicComputeUnitLimit !== false,
        ...(input.asLegacyTransaction !== undefined && { asLegacyTransaction: !!input.asLegacyTransaction }),
        ...(input.wrapAndUnwrapSol !== undefined && { wrapAndUnwrapSol: !!input.wrapAndUnwrapSol }),
        ...(input.prioritizationFeeLamports !== undefined
            ? { prioritizationFeeLamports: normalizePriorityFee(input.prioritizationFeeLamports) }
            : {}),
    };

    const response = await postJson(`${config.baseUrl}/swap/v1/swap`, body, jupiterHeaders(config));
    return {
        ...response,
        unsigned: true,
        signingCommand: response.swapTransaction ? `jup sign --tx ${response.swapTransaction}` : null,
        safety: {
            signed: false,
            sent: false,
            reviewBeforeSigning: true,
        },
    };
}

async function parseSwapTextWithXai(text, config, env) {
    const apiKey = env.XAI_API_KEY || env.GROK_API_KEY;
    const system = [
        'Extract a Solana Jupiter swap order as strict JSON.',
        'Return only JSON with keys: inputSymbol, outputSymbol, amount, slippageBps, confidence, notes.',
        'Only parse exact-input swaps where amount is the input token amount.',
        'If the text is ambiguous or asks to buy an exact output amount, return {"error":"ambiguous"}.',
    ].join(' ');

    const response = await postJson(`${config.xaiBaseUrl}/chat/completions`, {
        model: config.xaiModel,
        messages: [
            { role: 'system', content: system },
            { role: 'user', content: text },
        ],
        temperature: 0,
        max_tokens: 300,
    }, {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
    });

    const content = response.choices?.[0]?.message?.content || '';
    const parsed = parseJson(extractJsonObject(content));
    if (!parsed || parsed.error) {
        return { ok: false, error: parsed?.error || 'xAI parser did not return a usable swap order.', text };
    }
    return normalizeSwapParams({ ...parsed, source: 'xai-nl' }, config);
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

function normalizePriorityFee(value) {
    if (typeof value === 'number') return value;
    if (value && typeof value === 'object') return value;
    const n = parseInt(value, 10);
    if (!Number.isNaN(n)) return n;
    return undefined;
}

function requireJupiter(config) {
    if (!config.apiKeyConfigured) {
        throw new Error('JUPITER_API_KEY is required for Jupiter swap API calls.');
    }
}

function jupiterHeaders(config) {
    return {
        accept: 'application/json',
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey,
    };
}

async function getJson(url, headers = {}) {
    const res = await fetchWithTimeout(url, { headers });
    const text = await res.text();
    const body = parseJson(text);
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${maskSecretUrl(url)}: ${extractError(body, text)}`);
    return body;
}

async function postJson(url, payload, headers = {}) {
    const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
    });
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

function extractJsonObject(text) {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return text;
    return text.slice(start, end + 1);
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

function clampInt(value, min, max, fallback) {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function ok(data) {
    return { ok: true, data, meta: { source: 'JupiterSwap', unsignedOnly: true } };
}
