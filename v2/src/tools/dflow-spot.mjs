/**
 * DFlow Spot Tool — quote, build unsigned DFlow orders, and expose streams.
 */

import { executeDFlowSpotAction } from '../blockchain/dflow-spot.mjs';

const ACTIONS = [
    'status',
    'parse',
    'quote',
    'order',
    'orderStatus',
    'priorityFees',
    'tokens',
    'tokensWithDecimals',
    'venues',
    'streamInfo',
];

export const DFlowSpotTool = {
    name: 'DFlowSpot',
    description: 'DFlow Solana spot trading: parse requests, quote /order, build unsigned transactions, inspect fees, tokens, venues, and WebSocket stream templates. Does not sign or send transactions.',
    inputSchema: {
        type: 'object',
        properties: {
            action: {
                type: 'string',
                enum: ACTIONS,
                description: 'DFlow action. Use quote for quote-only /order, order to build an unsigned/signable transaction.',
            },
            text: { type: 'string', description: 'Natural-language spot request, e.g. "swap 1 SOL to USDC".' },
            prompt: { type: 'string', description: 'Alias for text.' },
            inputSymbol: { type: 'string', description: 'Input token symbol, e.g. SOL.' },
            outputSymbol: { type: 'string', description: 'Output token symbol, e.g. USDC.' },
            inputMint: { type: 'string', description: 'Input token mint address.' },
            outputMint: { type: 'string', description: 'Output token mint address.' },
            amount: { type: 'string', description: 'Human-readable exact input amount when token decimals are known.' },
            rawAmount: { type: 'string', description: 'Raw exact input amount in atomic units.' },
            amountRaw: { type: 'string', description: 'Alias for rawAmount.' },
            slippageBps: { type: ['number', 'string'], description: 'Slippage basis points or "auto". Defaults to DFLOW_DEFAULT_SLIPPAGE_BPS or auto.' },
            userPublicKey: { type: 'string', description: 'Wallet public key for building an unsigned DFlow order transaction.' },
            wallet: { type: 'string', description: 'Alias for userPublicKey.' },
            signature: { type: 'string', description: 'Transaction signature for orderStatus.' },
            lastValidBlockHeight: { type: ['string', 'number'], description: 'Optional block height for orderStatus expiry checks.' },
            baseMint: { type: 'string', description: 'Base mint for streamInfo.' },
            quoteMint: { type: 'string', description: 'Quote mint for streamInfo.' },
            baseSymbol: { type: 'string', description: 'Base symbol for streamInfo.' },
            quoteSymbol: { type: 'string', description: 'Quote symbol for streamInfo.' },
            prioritizationFeeLamports: { type: ['number', 'string'], description: 'auto, medium, high, veryHigh, disabled, or exact lamports.' },
            prioritizationFeeMaxLamports: { type: ['number', 'string'], description: 'Cap for adaptive priority fees.' },
            onlyDirectRoutes: { type: 'boolean', description: 'Restrict to direct routes.' },
            maxRouteLength: { type: ['number', 'string'], description: 'Maximum DFlow route length.' },
            dexes: { type: ['string', 'array'], description: 'Venue allow-list.' },
            excludeDexes: { type: ['string', 'array'], description: 'Venue deny-list.' },
            wrapAndUnwrapSol: { type: 'boolean', description: 'Whether DFlow should wrap and unwrap SOL.' },
            dynamicComputeUnitLimit: { type: 'boolean', description: 'Request dynamic compute unit limit.' },
        },
    },

    validateInput(input = {}) {
        const errors = [];
        if (input.action && !ACTIONS.includes(input.action)) {
            errors.push(`action must be one of: ${ACTIONS.join(', ')}`);
        }
        if (['quote', 'order'].includes(input.action) && !input.text && !input.prompt) {
            if (!((input.inputMint || input.inputSymbol) && (input.outputMint || input.outputSymbol) && (input.amount || input.rawAmount || input.amountRaw))) {
                errors.push('quote/order requires text or input/output/amount fields');
            }
        }
        if (input.action === 'orderStatus' && !input.signature) {
            errors.push('orderStatus requires signature');
        }
        return errors;
    },

    async call(input = {}) {
        try {
            return JSON.stringify(await executeDFlowSpotAction(input), null, 2);
        } catch (err) {
            return JSON.stringify({
                ok: false,
                error: {
                    category: 'dflow_spot',
                    code: 'DFLOW_SPOT_ERROR',
                    message: err.message,
                    retryable: /429|timeout|fetch|network|rate/i.test(err.message),
                },
            }, null, 2);
        }
    },
};
