/**
 * Solana Data Tool — read-only Helius, Birdeye, and Phoenix data surface.
 */

import { executeSolanaDataAction, HELIUS_DAS_METHODS } from '../blockchain/solana-data.mjs';

const ACTIONS = [
    'status',
    'dashboard',
    'heliusRpc',
    'heliusDas',
    'birdeyeTrending',
    'birdeyeSearch',
    'birdeyeWalletPortfolio',
    'birdeyeTokenPrice',
    'phoenixMarkets',
    'phoenixMarket',
    'phoenixSnapshot',
    'phoenixCandles',
    'phoenixTraderState',
    'phoenixTraderPnl',
    'phoenixWsInfo',
];

export const SolanaDataTool = {
    name: 'SolanaData',
    description: 'Read-only Solana data via Helius RPC/DAS, Birdeye token/wallet data, and Phoenix perps REST/WebSocket metadata.',
    inputSchema: {
        type: 'object',
        properties: {
            action: {
                type: 'string',
                enum: ACTIONS,
                description: 'Data action to run. Defaults to status.',
            },
            method: {
                type: 'string',
                description: `Helius RPC/DAS method. DAS methods: ${[...HELIUS_DAS_METHODS].join(', ')}`,
            },
            params: {
                type: ['object', 'array'],
                description: 'RPC/DAS parameters.',
            },
            symbol: { type: 'string', description: 'Phoenix market symbol, e.g. SOL.' },
            timeframe: { type: 'string', description: 'Phoenix candle timeframe: 1s, 5s, 1m, 5m, 15m, 30m, 1h, 4h, 1d.' },
            authority: { type: 'string', description: 'Phoenix trader authority wallet address.' },
            wallet: { type: 'string', description: 'Wallet address for Birdeye portfolio or Helius assets-by-owner.' },
            query: { type: 'string', description: 'Birdeye search query.' },
            address: { type: 'string', description: 'Token mint address for Birdeye price.' },
            limit: { type: 'number', description: 'Result limit.' },
            offset: { type: 'number', description: 'Result offset for Birdeye trending.' },
            startTime: { type: 'number', description: 'Phoenix candle startTime in Unix milliseconds.' },
            endTime: { type: 'number', description: 'Phoenix candle endTime in Unix milliseconds.' },
            enableExternalSource: { type: 'boolean', description: 'Include external Phoenix candle source when available.' },
        },
    },

    validateInput(input = {}) {
        const errors = [];
        if (input.action && !ACTIONS.includes(input.action)) {
            errors.push(`action must be one of: ${ACTIONS.join(', ')}`);
        }
        if (input.action === 'heliusDas' && !HELIUS_DAS_METHODS.has(input.method)) {
            errors.push(`method must be a supported Helius DAS method: ${[...HELIUS_DAS_METHODS].join(', ')}`);
        }
        if (['phoenixMarket', 'phoenixCandles'].includes(input.action) && !input.symbol) {
            errors.push('symbol is required for this Phoenix action');
        }
        if (['phoenixTraderState', 'phoenixTraderPnl'].includes(input.action) && !input.authority) {
            errors.push('authority is required for this Phoenix trader action');
        }
        if (input.action === 'birdeyeSearch' && !input.query) errors.push('query is required for birdeyeSearch');
        if (input.action === 'birdeyeTokenPrice' && !input.address) errors.push('address is required for birdeyeTokenPrice');
        return errors;
    },

    async call(input = {}) {
        try {
            return JSON.stringify(await executeSolanaDataAction(input), null, 2);
        } catch (err) {
            return JSON.stringify({
                ok: false,
                error: {
                    category: 'solana_data',
                    code: 'SOLANA_DATA_ERROR',
                    message: err.message,
                    retryable: /429|timeout|fetch|network/i.test(err.message),
                },
            }, null, 2);
        }
    },
};
