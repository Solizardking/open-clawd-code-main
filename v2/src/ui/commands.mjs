/**
 * Slash Commands — Open Clawd terminal commands.
 *
 * Each command is a function(args, state) that returns a string response.
 * Commands are invoked via /command-name in the REPL.
 */

import { SessionManager } from '../core/session.mjs';
import { CheckpointManager } from '../core/checkpoints.mjs';
import { PromptCache } from '../core/cache.mjs';
import { readEnv, listEnvVars } from '../config/env.mjs';
import { getSolanaDataStatus } from '../blockchain/solana-data.mjs';
import { getJupiterSwapStatus, parseSwapText } from '../blockchain/jupiter-swap.mjs';
import { getDFlowStatus, parseDFlowSpotText } from '../blockchain/dflow-spot.mjs';
import { getXaiStatus } from '../xai/capabilities.mjs';
import * as telemetry from '../telemetry/index.mjs';
import fs from 'fs';
import path from 'path';

const checkpoints = new CheckpointManager();
const promptCache = new PromptCache();
let sessionManager = null;

function getSession() {
    if (!sessionManager) sessionManager = new SessionManager();
    return sessionManager;
}

/**
 * All slash commands.
 */
export const COMMANDS = {
    '/help': {
        description: 'Show available commands',
        handler(args, state) {
            const lines = ['', 'Available commands:'];
            for (const [name, cmd] of Object.entries(COMMANDS)) {
                lines.push(`  ${name.padEnd(20)} ${cmd.description}`);
            }
            lines.push('');
            return lines.join('\n');
        },
    },

    '/clear': {
        description: 'Clear conversation history',
        handler(args, state) {
            state.messages.length = 0;
            state.turnCount = 0;
            return 'Conversation cleared.';
        },
    },

    '/compact': {
        description: 'Manually compact conversation context',
        handler(args, state) {
            const before = state.messages.length;
            const beforeTokens = state._contextManager
                ? state._contextManager.getTokenCount(state.messages)
                : 0;

            if (state._contextManager) {
                state.messages = state._contextManager.compact(state.messages);
            } else {
                if (state.messages.length > 10) {
                    state.messages = state.messages.slice(-8);
                }
            }

            const afterTokens = state._contextManager
                ? state._contextManager.getTokenCount(state.messages)
                : 0;

            return `Compacted: ${before} -> ${state.messages.length} messages` +
                (beforeTokens ? ` (~${beforeTokens} -> ~${afterTokens} tokens)` : '');
        },
    },

    '/cost': {
        description: 'Show token usage and estimated cost',
        handler(args, state) {
            const { input, output } = state.tokenUsage;
            // Use model-appropriate pricing
            const model = state.model || '';
            let priceIn = 3, priceOut = 15; // Sonnet default
            if (model.includes('haiku')) { priceIn = 0.25; priceOut = 1.25; }
            if (model.includes('opus')) { priceIn = 15; priceOut = 75; }

            const costIn = (input / 1_000_000) * priceIn;
            const costOut = (output / 1_000_000) * priceOut;
            const total = costIn + costOut;
            return [
                `Token usage: input=${input}, output=${output}`,
                `Estimated cost: $${total.toFixed(4)} (in: $${costIn.toFixed(4)}, out: $${costOut.toFixed(4)})`,
                `Model: ${state.model || 'default'}`,
                `Turns: ${state.turnCount}`,
            ].join('\n');
        },
    },

    '/doctor': {
        description: 'Check system health and configuration',
        handler(args, state) {
            const checks = [];
            checks.push(`Node.js: ${process.version}`);
            checks.push(`XAI_API_KEY: ${process.env.XAI_API_KEY || process.env.GROK_API_KEY ? 'set' : 'NOT SET'}`);
            checks.push(`XAI_IMAGE_MODEL: ${process.env.XAI_IMAGE_MODEL || 'grok-imagine-image-quality'}`);
            checks.push(`XAI_VIDEO_MODEL: ${process.env.XAI_VIDEO_MODEL || 'grok-imagine-video'}`);
            checks.push(`XAI_VOICE_MODEL: ${process.env.XAI_VOICE_MODEL || 'grok-voice-latest'}`);
            checks.push(`OPENROUTER_API_KEY: ${process.env.OPENROUTER_API_KEY ? 'set' : 'not set'}`);
            checks.push(`SOLANA_RPC_URL: ${process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'}`);
            checks.push(`HELIUS_API_KEY: ${process.env.HELIUS_API_KEY ? 'set' : 'not set'}`);
            checks.push(`HELIUS_RPC_URL: ${process.env.HELIUS_RPC_URL ? 'set' : 'not set'}`);
            checks.push(`BIRDEYE_API_KEY: ${process.env.BIRDEYE_API_KEY ? 'set' : 'not set'}`);
            checks.push(`JUPITER_API_KEY: ${process.env.JUPITER_API_KEY ? 'set' : 'not set'}`);
            checks.push(`DFLOW_API_KEY: ${process.env.DFLOW_API_KEY ? 'set' : 'not set'}`);
            checks.push(`DFLOW_TRADE_API_URL: ${process.env.DFLOW_TRADE_API_URL || (process.env.DFLOW_API_KEY ? 'https://quote-api.dflow.net' : 'https://dev-quote-api.dflow.net')}`);
            checks.push(`DFLOW_TRADE_API_WS_URL: ${process.env.DFLOW_TRADE_API_WS_URL || (process.env.DFLOW_API_KEY ? 'wss://quote-api.dflow.net' : 'wss://dev-quote-api.dflow.net')}`);
            checks.push(`PHOENIX_API_URL: ${process.env.PHOENIX_API_URL || 'https://perp-api.phoenix.trade'}`);
            checks.push(`PHOENIX_WS_URL: ${process.env.PHOENIX_WS_URL || 'wss://perp-api.phoenix.trade/v1/ws'}`);
            checks.push(`Model: ${state.model || 'default'}`);
            checks.push(`Tools: ${state.tools?.list?.()?.length || 0}`);
            checks.push(`Messages: ${state.messages.length}`);
            checks.push(`CWD: ${process.cwd()}`);
            checks.push(`Platform: ${process.platform}`);

            // Check API connectivity
            let apiStatus = 'unchecked';
            if (process.env.XAI_API_KEY || process.env.GROK_API_KEY || process.env.OPENROUTER_API_KEY) {
                apiStatus = 'AI key present';
            }
            checks.push(`API: ${apiStatus}`);

            // Check MCP servers
            const mcpCount = state._mcpClients?.length || 0;
            checks.push(`MCP servers: ${mcpCount}`);

            return `System check:\n${checks.map(c => `  ${c}`).join('\n')}`;
        },
    },

    '/fast': {
        description: 'Toggle fast mode (uses faster, cheaper model)',
        handler(args, state) {
            if (state.model?.includes('non-reasoning')) {
                state.model = 'grok-4.3';
                return 'Fast mode OFF — using grok-4.3';
            }
            state.model = 'grok-4.20-non-reasoning';
            return 'Fast mode ON — using grok-4.20-non-reasoning';
        },
    },

    '/model': {
        description: 'Show or switch model',
        handler(args, state) {
            if (args) {
                state.model = args;
                return `Model switched to: ${args}`;
            }
            return `Current model: ${state.model || 'default'}`;
        },
    },

    '/tokens': {
        description: 'Show token usage and context size',
        handler(args, state) {
            const contextTokens = state._contextManager
                ? state._contextManager.getTokenCount(state.messages)
                : '?';
            return [
                `Input: ${state.tokenUsage.input}, Output: ${state.tokenUsage.output}`,
                `Messages: ${state.messages.length}`,
                `Context: ~${contextTokens} tokens`,
            ].join('\n');
        },
    },

    '/tools': {
        description: 'List available tools',
        handler(args, state) {
            const tools = state.tools?.list?.() || [];
            if (tools.length === 0) return 'No tools registered.';
            const lines = tools.map(t => `  ${t.name.padEnd(20)} ${(t.description || '').slice(0, 55)}`);
            return `Tools (${tools.length}):\n${lines.join('\n')}`;
        },
    },

    '/quit': {
        description: 'Exit the REPL',
        handler() { return 'EXIT'; },
    },

    '/exit': {
        description: 'Exit the REPL',
        handler() { return 'EXIT'; },
    },

    '/bug': {
        description: 'Report a bug',
        handler() {
            return 'Report bugs in the Open Clawd project tracker configured by the current maintainer.';
        },
    },

    '/review': {
        description: 'Review recent changes',
        handler(args, state) {
            try {
                const { execSync } = require('child_process');
                const diff = execSync('git diff --stat HEAD~1 2>/dev/null || echo "No git history"', { encoding: 'utf-8' });
                return `Recent changes:\n${diff}`;
            } catch {
                return 'Unable to review changes (not in a git repo or no history).';
            }
        },
    },

    '/init': {
        description: 'Initialize Open Clawd in current directory',
        handler() {
            const clawdDir = path.join(process.cwd(), '.clawd');
            fs.mkdirSync(clawdDir, { recursive: true });
            const settingsFile = path.join(clawdDir, 'settings.json');
            if (!fs.existsSync(settingsFile)) {
                fs.writeFileSync(settingsFile, JSON.stringify({
                    model: 'grok-4.3',
                    permissions: {},
                    hooks: {},
                    perps: {
                        mode: 'paper',
                        rpcUrl: process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
                        heliusRpcUrl: process.env.HELIUS_RPC_URL || '',
                        birdeyeBaseUrl: process.env.BIRDEYE_BASE_URL || 'https://public-api.birdeye.so',
                        jupiterBaseUrl: process.env.JUPITER_BASE_URL || 'https://api.jup.ag',
                        jupiterDefaultSlippageBps: parseInt(process.env.JUPITER_DEFAULT_SLIPPAGE_BPS || '50', 10),
                        dflowTradeApiUrl: process.env.DFLOW_TRADE_API_URL || (process.env.DFLOW_API_KEY ? 'https://quote-api.dflow.net' : 'https://dev-quote-api.dflow.net'),
                        dflowTradeApiWsUrl: process.env.DFLOW_TRADE_API_WS_URL || (process.env.DFLOW_API_KEY ? 'wss://quote-api.dflow.net' : 'wss://dev-quote-api.dflow.net'),
                        dflowSettlementMint: process.env.DFLOW_SETTLEMENT_MINT || 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
                        phoenixApiUrl: process.env.PHOENIX_API_URL || 'https://perp-api.phoenix.trade',
                        phoenixWsUrl: process.env.PHOENIX_WS_URL || 'wss://perp-api.phoenix.trade/v1/ws',
                    },
                }, null, 2));
            }
            return `Initialized .clawd/ in ${process.cwd()}`;
        },
    },

    '/login': {
        description: 'Set xAI or OpenRouter API key for this process',
        handler(args) {
            const [provider, maybeKey] = args.trim().split(/\s+/, 2);
            if (provider === 'openrouter' && maybeKey) {
                process.env.OPENROUTER_API_KEY = maybeKey;
                return 'OpenRouter API key set for this process.';
            }
            if (args) {
                process.env.XAI_API_KEY = args;
                return 'xAI API key set for this process.';
            }
            return 'Usage: /login <xai-api-key> or /login openrouter <openrouter-api-key>';
        },
    },

    '/logout': {
        description: 'Clear API keys for this process',
        handler() {
            delete process.env.XAI_API_KEY;
            delete process.env.GROK_API_KEY;
            delete process.env.OPENROUTER_API_KEY;
            return 'API keys cleared for this process.';
        },
    },

    '/status': {
        description: 'Show session status',
        handler(args, state) {
            const session = getSession();
            const info = session.info();
            return [
                `Session: ${info.id}`,
                `Project: ${info.projectDir}`,
                `Started: ${info.startedAt}`,
                `Model: ${state.model}`,
                `Turns: ${state.turnCount}`,
                `Messages: ${state.messages.length}`,
            ].join('\n');
        },
    },

    '/config': {
        description: 'Show current configuration',
        handler(args, state) {
            const env = readEnv();
            const lines = ['Configuration:'];
            for (const [key, val] of Object.entries(env)) {
                if (key.includes('KEY') || key.includes('TOKEN')) continue;
                lines.push(`  ${key}: ${val}`);
            }
            return lines.join('\n');
        },
    },

    '/perps': {
        description: 'Show Solana perps configuration and paper-trading commands',
        handler(args, state) {
            const env = readEnv();
            const solana = getSolanaDataStatus();
            const mode = process.env.OPEN_CLAWD_PERPS_MODE || env.OPEN_CLAWD_PERPS_MODE || 'paper';
            return [
                'Open Clawd perps:',
                `  Mode: ${mode}`,
                `  RPC: ${process.env.SOLANA_RPC_URL || env.SOLANA_RPC_URL}`,
                `  Helius: ${solana.helius.configured ? 'configured' : 'not configured'}`,
                `  Birdeye: ${solana.birdeye.configured ? 'configured' : 'not configured'}`,
                `  Phoenix API: ${process.env.PHOENIX_API_URL || env.PHOENIX_API_URL}`,
                `  Phoenix WS: ${solana.phoenix.websocketUrl}`,
                `  Wallet: ${process.env.SOLANA_PRIVATE_KEY ? 'configured' : 'not configured'}`,
                '',
                'Read-only data tools:',
                '  SolanaData action=phoenixWsInfo symbol=SOL',
                '  SolanaData action=dashboard symbol=SOL wallet=<address>',
                '  SolanaData action=heliusDas method=getAssetsByOwner params={ ownerAddress }',
                '  SolanaData action=birdeyeTrending limit=20',
                '',
                'Paper-first prompts:',
                '  analyze SOL-PERP funding, orderbook depth, and 4h momentum',
                '  build a paper grid strategy for SOL-PERP with risk limits',
                '  summarize current positions and margin assumptions',
            ].join('\n');
        },
    },

    '/solana': {
        description: 'Show read-only Helius, Birdeye, Phoenix, and wallet data capabilities',
        handler(args, state) {
            const status = getSolanaDataStatus();
            return [
                'Solana data layer:',
                `  Chain: ${status.chain}`,
                `  Helius RPC/DAS: ${status.helius.configured ? 'configured' : 'not configured'}`,
                `  Helius RPC URL: ${status.helius.rpcUrl}`,
                `  Birdeye: ${status.birdeye.configured ? 'configured' : 'not configured'} (${status.birdeye.baseUrl})`,
                `  Phoenix REST: ${status.phoenix.restUrl}`,
                `  Phoenix WS: ${status.phoenix.websocketUrl}`,
                `  Wallet watch address: ${status.wallet.watchAddress}`,
                `  Read-only: ${status.safety.readOnly ? 'yes' : 'no'}`,
                '',
                'Tool examples:',
                '  SolanaData action=status',
                '  SolanaData action=heliusRpc method=getSlot params=[]',
                '  SolanaData action=heliusDas method=searchAssets params={ ownerAddress, tokenType }',
                '  SolanaData action=birdeyeSearch query=JUP',
                '  SolanaData action=birdeyeWalletPortfolio wallet=<address>',
                '  SolanaData action=phoenixCandles symbol=SOL timeframe=1m limit=100',
                '  SolanaData action=phoenixWsInfo symbol=SOL timeframe=1m',
            ].join('\n');
        },
    },

    '/swap': {
        description: 'Show Jupiter swap quote/build workflow and parse natural-language swaps',
        handler(args, state) {
            const status = getJupiterSwapStatus();
            const lines = [
                'Jupiter swap:',
                `  API: ${status.jupiter.configured ? 'configured' : 'not configured'} (${status.jupiter.baseUrl})`,
                `  Wallet: ${status.wallet.watchAddress}`,
                `  Natural language: local parser ${status.naturalLanguage.localParser ? 'on' : 'off'}, xAI ${status.naturalLanguage.xaiConfigured ? 'configured' : 'not configured'}`,
                `  Default slippage: ${status.defaults.slippageBps} bps`,
                `  Signs/sends: ${status.safety.signsTransactions ? 'yes' : 'no'}/${status.safety.sendsTransactions ? 'yes' : 'no'}`,
                '',
            ];

            if (args?.trim()) {
                const parsed = parseSwapText(args);
                lines.push('Parsed request:');
                lines.push(JSON.stringify(parsed, null, 2));
                lines.push('');
            }

            lines.push('Tool examples:');
            lines.push('  JupiterSwap action=preview text="swap 1 SOL to USDC"');
            lines.push('  JupiterSwap action=quote inputSymbol=SOL outputSymbol=USDC amount=1 slippageBps=50');
            lines.push('  JupiterSwap action=build inputSymbol=SOL outputSymbol=USDC amount=1 userPublicKey=<wallet>');
            lines.push('  JupiterSwap action=preview text="swap 25 USDC to JUP" useAi=true');
            lines.push('');
            lines.push('Execution boundary: returns quotes and unsigned transactions only. Review then sign outside Open Clawd with `jup sign --tx <base64-transaction>`.');
            return lines.join('\n');
        },
    },

    '/dflow': {
        description: 'Show DFlow spot trading, priority fee, venue, and stream capabilities',
        handler(args, state) {
            const status = getDFlowStatus();
            return [
                'DFlow spot:',
                `  API: ${status.dflow.configured ? 'configured' : 'not configured'} (${status.dflow.restUrl})`,
                `  WebSocket: ${status.dflow.wsUrl}`,
                `  Metadata API: ${status.dflow.metadataUrl}`,
                `  Wallet: ${status.wallet.watchAddress}`,
                `  Default slippage: ${status.defaults.slippageBps}`,
                `  Default priority fee: ${status.defaults.priorityFee}`,
                `  Signs/sends: ${status.safety.signsTransactions ? 'yes' : 'no'}/${status.safety.sendsTransactions ? 'yes' : 'no'}`,
                '',
                'Tool examples:',
                '  DFlowSpot action=status',
                '  DFlowSpot action=priorityFees',
                '  DFlowSpot action=tokensWithDecimals',
                '  DFlowSpot action=venues',
                '  DFlowSpot action=streamInfo inputSymbol=SOL outputSymbol=USDC',
                '  DFlowSpot action=orderStatus signature=<tx-signature>',
                '',
                'Use /spot <request> for natural-language spot quote/order examples.',
            ].join('\n');
        },
    },

    '/spot': {
        description: 'Show DFlow spot quote/build workflow and parse natural-language spot trades',
        handler(args, state) {
            const status = getDFlowStatus();
            const lines = [
                'DFlow spot trading:',
                `  API: ${status.dflow.configured ? 'configured' : 'not configured'} (${status.dflow.restUrl})`,
                `  Streams: quote=${status.streams.quoteStream}, book=${status.streams.bookStream}`,
                `  Wallet: ${status.wallet.watchAddress}`,
                `  Default slippage: ${status.defaults.slippageBps}`,
                `  Priority fee default: ${status.defaults.priorityFee}`,
                `  Signs/sends: ${status.safety.signsTransactions ? 'yes' : 'no'}/${status.safety.sendsTransactions ? 'yes' : 'no'}`,
                '',
            ];

            if (args?.trim()) {
                const parsed = parseDFlowSpotText(args);
                lines.push('Parsed request:');
                lines.push(JSON.stringify(parsed, null, 2));
                lines.push('');
            }

            lines.push('Tool examples:');
            lines.push('  DFlowSpot action=quote text="swap 1 SOL to USDC"');
            lines.push('  DFlowSpot action=quote inputSymbol=SOL outputSymbol=USDC amount=1 slippageBps=auto');
            lines.push('  DFlowSpot action=order inputSymbol=SOL outputSymbol=USDC amount=1 userPublicKey=<wallet>');
            lines.push('  DFlowSpot action=streamInfo inputSymbol=SOL outputSymbol=USDC');
            lines.push('  DFlowSpot action=priorityFees');
            lines.push('');
            lines.push('Execution boundary: returns quotes, metadata, streams, and unsigned/signable DFlow order transactions only. Review and sign with an external wallet flow.');
            return lines.join('\n');
        },
    },

    '/xai': {
        description: 'Show xAI search, image, video, and voice capabilities',
        handler(args, state) {
            const status = getXaiStatus();
            return [
                'xAI capabilities:',
                `  API key: ${status.configured ? 'configured' : 'not configured'}`,
                `  Base URL: ${status.baseUrl}`,
                `  Text model: ${status.models.text}`,
                `  Image model: ${status.models.image}`,
                `  Video model: ${status.models.video}`,
                `  Voice model: ${status.models.voice}`,
                `  TTS: voice=${status.models.ttsVoice}, language=${status.models.ttsLanguage}`,
                '',
                'Tool examples:',
                '  XaiCapabilities action=webSearch prompt="latest xAI API news" enableImageSearch=true',
                '  XaiCapabilities action=xSearch prompt="what are people saying about Solana?" allowedXHandles=elonmusk',
                '  XaiCapabilities action=imageGenerate prompt="a Solana trading terminal in neon" aspectRatio=16:9',
                '  XaiCapabilities action=imageEdit prompt="make this a pencil sketch" imageUrl=<url>',
                '  XaiCapabilities action=videoGenerate prompt="a rocket launching from Mars" duration=10',
                '  XaiCapabilities action=imageToVideo prompt="animate this scene" imageUrl=<url> duration=6',
                '  XaiCapabilities action=videoEdit prompt="add sunglasses" videoUrl=<mp4-url>',
                '  XaiCapabilities action=videoExtend prompt="continue the pan" videoUrl=<mp4-url> duration=5',
                '  XaiCapabilities action=videoStatus requestId=<request_id>',
            ].join('\n');
        },
    },

    '/voice': {
        description: 'Show xAI voice, ephemeral token, TTS, and STT workflow',
        handler(args, state) {
            const status = getXaiStatus();
            return [
                'xAI voice:',
                `  API key: ${status.configured ? 'configured' : 'not configured'}`,
                `  Realtime model: ${status.models.voice}`,
                `  Default TTS voice/language: ${status.models.ttsVoice}/${status.models.ttsLanguage}`,
                '',
                'Tool examples:',
                '  XaiCapabilities action=voiceEphemeralToken seconds=300',
                '  XaiCapabilities action=tts text="Hello from Open Clawd" outputPath=voice.mp3',
                '  XaiCapabilities action=tts text="Hello world" withTimestamps=true',
                '  XaiCapabilities action=stt url=<audio-url>',
                '',
                'Browser/mobile clients should use ephemeral tokens, never XAI_API_KEY directly.',
            ].join('\n');
        },
    },

    '/memory': {
        description: 'Show conversation memory usage',
        handler(args, state) {
            const msgSize = JSON.stringify(state.messages).length;
            const tokenEst = state._contextManager
                ? state._contextManager.getTokenCount(state.messages)
                : Math.ceil(msgSize / 4);
            return `Memory: ${state.messages.length} messages, ~${(msgSize / 1024).toFixed(1)}KB, ~${tokenEst} tokens`;
        },
    },

    '/forget': {
        description: 'Remove last N messages',
        handler(args, state) {
            const n = parseInt(args) || 2;
            const removed = state.messages.splice(-n, n);
            return `Removed ${removed.length} messages.`;
        },
    },

    '/effort': {
        description: 'Set effort level (low/normal/high)',
        handler(args, state) {
            const levels = ['low', 'normal', 'high'];
            if (args && levels.includes(args)) {
                state._effortLevel = args;
                return `Effort level set to: ${args}`;
            }
            return `Current effort: ${state._effortLevel || 'normal'}. Options: low, normal, high`;
        },
    },

    '/think': {
        description: 'Toggle extended thinking',
        handler(args, state) {
            state._thinking = !state._thinking;
            return `Extended thinking: ${state._thinking ? 'ON' : 'OFF'}`;
        },
    },

    '/plan': {
        description: 'Enter plan mode (read-only)',
        handler(args, state) {
            state._planMode = !state._planMode;
            return `Plan mode: ${state._planMode ? 'ON (read-only)' : 'OFF'}`;
        },
    },

    '/vim': {
        description: 'Toggle vim keybindings',
        handler(args, state) {
            state._vimMode = !state._vimMode;
            return `Vim mode: ${state._vimMode ? 'ON' : 'OFF'}`;
        },
    },

    '/terminal-setup': {
        description: 'Show terminal setup info',
        handler() {
            return [
                'Terminal setup:',
                `  TERM: ${process.env.TERM || 'unknown'}`,
                `  COLUMNS: ${process.stdout.columns || 'unknown'}`,
                `  ROWS: ${process.stdout.rows || 'unknown'}`,
                `  Color: ${process.stdout.hasColors?.() ? 'yes' : 'unknown'}`,
                `  Unicode: ${process.env.LANG?.includes('UTF') ? 'yes' : 'unknown'}`,
            ].join('\n');
        },
    },

    '/mcp': {
        description: 'Show MCP server status',
        handler(args, state) {
            if (!state._mcpClients || state._mcpClients.length === 0) {
                return 'No MCP servers connected.';
            }
            const lines = state._mcpClients.map((c, i) =>
                `  ${i + 1}. ${c.config?.command || 'unknown'} — ${c.connected ? 'connected' : 'disconnected'}`
            );
            return `MCP servers:\n${lines.join('\n')}`;
        },
    },

    '/permissions': {
        description: 'Show permission mode',
        handler(args, state) {
            return `Permission mode: ${state._permissionMode || 'default'}`;
        },
    },

    '/hooks': {
        description: 'Show configured hooks',
        handler(args, state) {
            if (!state._hooks) return 'No hooks configured.';
            const hooks = state._hooks;
            const lines = [];
            for (const [event, handlers] of Object.entries(hooks)) {
                const arr = Array.isArray(handlers) ? handlers : [handlers];
                lines.push(`  ${event}: ${arr.length} handler(s)`);
            }
            return lines.length > 0 ? `Hooks:\n${lines.join('\n')}` : 'No hooks configured.';
        },
    },

    '/agents': {
        description: 'List custom agents',
        handler(args, state) {
            if (!state._agentLoader) return 'No agent loader initialized.';
            const agents = state._agentLoader.list();
            if (agents.length === 0) return 'No custom agents loaded.';
            return `Agents:\n${agents.map(a => `  ${a.name}: ${a.description}`).join('\n')}`;
        },
    },

    '/skills': {
        description: 'List available skills',
        handler(args, state) {
            if (!state._skillsLoader) return 'No skills loaded.';
            const skills = state._skillsLoader.list();
            if (skills.length === 0) return 'No skills loaded.';
            return `Skills:\n${skills.map(s => `  /${s.name}: ${s.description}`).join('\n')}`;
        },
    },

    '/schedule': {
        description: 'List scheduled tasks',
        handler() {
            const { cronStore } = require('../tools/cron-create.mjs');
            if (!cronStore || cronStore.size === 0) return 'No scheduled tasks.';
            const lines = [];
            for (const [, job] of cronStore) {
                lines.push(`  ${job.id}: ${job.name} (${job.schedule})`);
            }
            return `Scheduled:\n${lines.join('\n')}`;
        },
    },

    '/extra-usage': {
        description: 'Show detailed usage stats',
        handler(args, state) {
            const cacheStats = promptCache.getStats();
            const telemetryStats = telemetry.getStats();
            return [
                `Tokens: in=${state.tokenUsage.input}, out=${state.tokenUsage.output}`,
                `Cache: hits=${cacheStats.cacheHits}, misses=${cacheStats.cacheMisses}, rate=${cacheStats.hitRate}`,
                `Telemetry: ${telemetryStats.totalEvents} events`,
            ].join('\n');
        },
    },

    '/undo': {
        description: 'Undo last file edit (restore checkpoint)',
        handler() {
            const result = checkpoints.undo();
            if (!result) return 'No checkpoints to undo.';
            if (result.restored) return `Restored: ${result.filePath}`;
            return `Undo failed: ${result.error || 'unknown error'}`;
        },
    },

    '/diff': {
        description: 'Show git diff',
        handler() {
            try {
                const { execSync } = require('child_process');
                return execSync('git diff --stat 2>/dev/null || echo "Not in a git repo"', { encoding: 'utf-8' });
            } catch {
                return 'Unable to show diff.';
            }
        },
    },

    '/listen': {
        description: 'Toggle listening mode (voice input stub)',
        handler(args, state) {
            state._listening = !state._listening;
            return `Listening mode: ${state._listening ? 'ON (stub)' : 'OFF'}`;
        },
    },

    '/commit': {
        description: 'Create a git commit with AI message',
        handler(args) {
            try {
                // Security: use execFileSync with discrete args so the commit
                // message is never shell-interpolated (prevents injection via
                // crafted message strings containing shell metacharacters).
                const { execFileSync } = require('child_process');
                const msg = args || 'Update from Open Clawd';
                execFileSync('git', ['add', '-A'], { encoding: 'utf-8' });
                execFileSync('git', ['commit', '-m', msg], { encoding: 'utf-8' });
                return `Committed: ${msg}`;
            } catch (err) {
                return `Commit failed: ${err.message}`;
            }
        },
    },

    '/pr': {
        description: 'Create a pull request (stub)',
        handler() {
            return 'PR creation requires gh CLI. Run: gh pr create --fill';
        },
    },

    '/release': {
        description: 'Create a release (stub)',
        handler() {
            return 'Release creation requires gh CLI. Run: gh release create <tag>';
        },
    },
};

/**
 * Execute a slash command.
 * @param {string} input - full command string (e.g., "/model grok-4.3")
 * @param {object} state - agent loop state
 * @returns {{ response: string, exit: boolean }}
 */
export function executeCommand(input, state) {
    const parts = input.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1).join(' ');

    const command = COMMANDS[cmd];
    if (!command) {
        return { response: `Unknown command: ${cmd}. Type /help for available commands.`, exit: false };
    }

    const response = command.handler(args, state);
    return { response, exit: response === 'EXIT' };
}

/**
 * Get command completions for tab-complete.
 * @param {string} partial
 * @returns {string[]}
 */
export function getCompletions(partial) {
    return Object.keys(COMMANDS).filter(c => c.startsWith(partial));
}
