/**
 * Jupiter Swap Tool — quote and build unsigned Jupiter swap transactions.
 */

import { executeJupiterSwapAction } from '../blockchain/jupiter-swap.mjs';

const ACTIONS = ['status', 'parse', 'quote', 'build', 'preview'];

export const JupiterSwapTool = {
    name: 'JupiterSwap',
    description: 'Parse natural-language Solana swaps, get Jupiter quotes, and build unsigned swap transactions. Does not sign or send transactions.',
    inputSchema: {
        type: 'object',
        properties: {
            action: {
                type: 'string',
                enum: ACTIONS,
                description: 'Swap action. Use preview for natural language quote previews.',
            },
            text: { type: 'string', description: 'Natural-language swap request, e.g. "swap 1 SOL to USDC".' },
            prompt: { type: 'string', description: 'Alias for text.' },
            useAi: { type: 'boolean', description: 'Use xAI as a fallback parser when local parsing fails.' },
            inputSymbol: { type: 'string', description: 'Input token symbol, e.g. SOL.' },
            outputSymbol: { type: 'string', description: 'Output token symbol, e.g. USDC.' },
            inputMint: { type: 'string', description: 'Input token mint address.' },
            outputMint: { type: 'string', description: 'Output token mint address.' },
            amount: { type: 'string', description: 'Human-readable exact input amount when input token decimals are known.' },
            rawAmount: { type: 'string', description: 'Raw exact input amount in atomic units.' },
            slippageBps: { type: 'number', description: 'Slippage in basis points. Defaults to JUPITER_DEFAULT_SLIPPAGE_BPS or 50.' },
            restrictIntermediateTokens: { type: 'boolean', description: 'Restrict intermediate routes to more stable tokens.' },
            onlyDirectRoutes: { type: 'boolean', description: 'Only quote direct routes.' },
            asLegacyTransaction: { type: 'boolean', description: 'Request legacy transaction format.' },
            userPublicKey: { type: 'string', description: 'Wallet public key for building an unsigned transaction.' },
            wallet: { type: 'string', description: 'Alias for userPublicKey.' },
            quoteResponse: { type: 'object', description: 'Jupiter quote response to build from.' },
            dynamicComputeUnitLimit: { type: 'boolean', description: 'Ask Jupiter to estimate compute unit limit.' },
            prioritizationFeeLamports: { type: ['number', 'object', 'string'], description: 'Jupiter prioritization fee option.' },
            wrapAndUnwrapSol: { type: 'boolean', description: 'Whether Jupiter should wrap and unwrap SOL.' },
        },
    },

    validateInput(input = {}) {
        const errors = [];
        if (input.action && !ACTIONS.includes(input.action)) {
            errors.push(`action must be one of: ${ACTIONS.join(', ')}`);
        }
        if (['quote', 'build'].includes(input.action) && !input.quoteResponse && !input.text && !input.prompt) {
            if (!((input.inputMint || input.inputSymbol) && (input.outputMint || input.outputSymbol) && (input.amount || input.rawAmount))) {
                errors.push('quote/build requires text, quoteResponse, or input/output/amount fields');
            }
        }
        return errors;
    },

    async call(input = {}) {
        try {
            return JSON.stringify(await executeJupiterSwapAction(input), null, 2);
        } catch (err) {
            return JSON.stringify({
                ok: false,
                error: {
                    category: 'jupiter_swap',
                    code: 'JUPITER_SWAP_ERROR',
                    message: err.message,
                    retryable: /429|timeout|fetch|network/i.test(err.message),
                },
            }, null, 2);
        }
    },
};
