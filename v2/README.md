# Open Clawd v2 Technical Guide

> Part of the **Open Clawd** monorepo. The v2 surface is the canonical
> Open Clawd CLI: Grok-first coding, multi-provider routing, and
> Solana perps. The repo root (`../README.md`) describes the full
> monorepo (v2, clawd-code, clawd-grok, .esp). The top-level
> `src/index.mjs` re-exports this entry, and the root `package.json`
> exposes `open-clawd`, `clawd`, and `occ` bins that all launch v2.

## Quick Start

```bash
export XAI_API_KEY=xai-...
node src/index.mjs "hello"
node src/index.mjs
node src/index.mjs -m openrouter/x-ai/grok-code-fast-1 -p "review providers"
```

## Provider Routing

| Model prefix | Provider | Key |
| --- | --- | --- |
| `grok*`, `xai/*`, `x-ai/*` | xAI Grok | `XAI_API_KEY` or `GROK_API_KEY` |
| `openrouter/*` | OpenRouter | `OPENROUTER_API_KEY` |
| `gpt*`, `o1*`, `o3*` | OpenAI | `OPENAI_API_KEY` |
| `claude*`, `anthropic*` | Anthropic compatibility | `ANTHROPIC_API_KEY` |
| `gemini*` | Google | `GOOGLE_API_KEY` or `GEMINI_API_KEY` |

Default model: `grok-4.3`.

Fast mode: `grok-4.20-non-reasoning`.

## Perps Surface

`/perps` reports:

| Setting | Env var | Default |
| --- | --- | --- |
| xAI image model | `XAI_IMAGE_MODEL` | `grok-imagine-image-quality` |
| xAI video model | `XAI_VIDEO_MODEL` | `grok-imagine-video` |
| xAI voice model | `XAI_VOICE_MODEL` | `grok-voice-latest` |
| Mode | `OPEN_CLAWD_PERPS_MODE` | `paper` |
| Solana RPC | `SOLANA_RPC_URL` | `https://api.mainnet-beta.solana.com` |
| Helius API | `HELIUS_API_KEY` | unset |
| Helius RPC | `HELIUS_RPC_URL` | derived from `HELIUS_API_KEY` when present |
| Birdeye API | `BIRDEYE_API_KEY` | unset |
| Jupiter API | `JUPITER_API_KEY` | unset |
| Jupiter wallet | `JUPITER_WALLET_ADDRESS` | unset |
| Jupiter slippage | `JUPITER_DEFAULT_SLIPPAGE_BPS` | `50` |
| DFlow API | `DFLOW_API_KEY` | unset |
| DFlow REST | `DFLOW_TRADE_API_URL` | prod with key, otherwise dev |
| DFlow WebSocket | `DFLOW_TRADE_API_WS_URL` | prod with key, otherwise dev |
| DFlow wallet | `DFLOW_WALLET_ADDRESS` | unset |
| DFlow slippage | `DFLOW_DEFAULT_SLIPPAGE_BPS` | `auto` |
| DFlow priority fee | `DFLOW_DEFAULT_PRIORITY_FEE` | `auto` |
| Wallet watch address | `SOLANA_WALLET_ADDRESS` | unset |
| Phoenix API | `PHOENIX_API_URL` | `https://perp-api.phoenix.trade` |
| Phoenix WebSocket | `PHOENIX_WS_URL` | `wss://perp-api.phoenix.trade/v1/ws` |
| Wallet key | `SOLANA_PRIVATE_KEY` | unset |

This is intentionally paper-first. The command gives analysis prompts and config status; it does not place live orders.

## Solana Data Tool

`SolanaData` is a read-only built-in tool for Helius RPC/DAS, Birdeye token and wallet data, and Phoenix perps REST/WebSocket metadata.

| Action family | Examples |
| --- | --- |
| Helius RPC/DAS | `heliusRpc`, `heliusDas` with `getAsset`, `getAssetsByOwner`, `searchAssets`, `getTokenAccounts`, `getSignaturesForAsset` |
| Birdeye | `birdeyeTrending`, `birdeyeSearch`, `birdeyeWalletPortfolio`, `birdeyeTokenPrice` |
| Phoenix perps | `phoenixMarkets`, `phoenixMarket`, `phoenixSnapshot`, `phoenixCandles`, `phoenixTraderState`, `phoenixTraderPnl`, `phoenixWsInfo` |

Use `/solana` to inspect configured capabilities without exposing keys. The tool rejects transaction-submission RPC methods and returns a JSON success/error envelope for agent use.

## Jupiter Swap Tool

`JupiterSwap` is an unsigned-only swap integration for natural-language parsing, Jupiter quotes, and unsigned transaction builds.

```text
/swap swap 1 SOL to USDC
JupiterSwap action=preview text="swap 1 SOL to USDC"
JupiterSwap action=quote inputSymbol=SOL outputSymbol=USDC amount=1 slippageBps=50
JupiterSwap action=build inputSymbol=SOL outputSymbol=USDC amount=1 userPublicKey=<wallet>
```

The tool never signs or broadcasts. Review the quote and unsigned transaction before signing externally with `jup sign --tx <base64-transaction>`. Set `useAi=true` to use `XAI_API_KEY` as a fallback parser for natural-language swap requests.

## DFlow Spot Tool

`DFlowSpot` is an unsigned-only DFlow Trading API integration for spot quotes, `/order` transaction builds, priority fees, tokens, venues, and stream templates.

```text
/dflow
/spot swap 1 SOL to USDC
DFlowSpot action=quote text="swap 1 SOL to USDC"
DFlowSpot action=quote inputSymbol=SOL outputSymbol=USDC amount=1 slippageBps=auto
DFlowSpot action=order inputSymbol=SOL outputSymbol=USDC amount=1 userPublicKey=<wallet>
DFlowSpot action=streamInfo inputSymbol=SOL outputSymbol=USDC
DFlowSpot action=priorityFees
DFlowSpot action=tokensWithDecimals
DFlowSpot action=venues
```

When `DFLOW_API_KEY` is set, requests include `x-api-key` and default to the production Trading API. Without it, the tool defaults to DFlow developer endpoints. The tool never signs or broadcasts DFlow transactions.

## xAI Capabilities Tool

`XaiCapabilities` exposes xAI Web Search, X Search, image generation/editing, video generation/editing/extension, image-to-video, voice ephemeral tokens, TTS, and STT.

```text
/xai
/voice
XaiCapabilities action=webSearch prompt="latest xAI API news" enableImageSearch=true
XaiCapabilities action=xSearch prompt="what are people saying about Solana?"
XaiCapabilities action=imageGenerate prompt="a Solana trading terminal in neon" aspectRatio=16:9
XaiCapabilities action=imageEdit prompt="make this a pencil sketch" imageUrl=<url>
XaiCapabilities action=videoGenerate prompt="a rocket launching from Mars" duration=10
XaiCapabilities action=imageToVideo prompt="animate this scene" imageUrl=<url> duration=6
XaiCapabilities action=videoEdit prompt="add sunglasses" videoUrl=<mp4-url>
XaiCapabilities action=videoExtend prompt="continue the pan" videoUrl=<mp4-url> duration=5
XaiCapabilities action=voiceEphemeralToken seconds=300
XaiCapabilities action=tts text="Hello from Open Clawd" outputPath=voice.mp3
XaiCapabilities action=stt url=<audio-url>
```

The tool reads `XAI_API_KEY` or `GROK_API_KEY` from env and never stores it. Browser/mobile voice clients should use `voiceEphemeralToken` instead of direct API-key authentication.

## Architecture

```text
v2/src/
├── blockchain/              # Read-only Helius, Birdeye, and Phoenix integration
├── core/
├── xai/                     # xAI search, image, video, and voice integration
│   ├── agent-loop.mjs       # Async generator agent loop
│   ├── streaming.mjs        # SSE handler for Anthropic compatibility
│   ├── context-manager.mjs  # Token tracking and compaction
│   ├── system-prompt.mjs    # Instruction file loading
│   ├── session.mjs          # Save/resume
│   ├── checkpoints.mjs      # File checkpointing and undo
│   ├── cache.mjs            # Prompt cache markers
│   ├── rate-limiter.mjs     # Retry/backoff helpers
│   ├── providers.mjs        # xAI, OpenRouter, OpenAI, Anthropic, Google
│   └── scheduler.mjs        # Cron task scheduling
├── tools/                   # Built-in tools
├── mcp/                     # MCP transports
├── permissions/             # Permission checks and sandbox
├── hooks/                   # Tool lifecycle hooks
├── agents/                  # Custom agent definitions
├── skills/                  # Skill discovery and execution
├── plugins/                 # Plugin discovery
├── auth/                    # OAuth compatibility
├── config/                  # Settings, CLI args, env schema
├── ui/                      # REPL, Ink app, slash commands
└── telemetry/               # Local telemetry stub
```

## Config Lookup

Open Clawd reads settings in this order, later files overriding earlier defaults:

1. `~/.clawd/settings.json`
2. `<project>/.clawd/settings.json`
3. `<project>/.clawd/settings.local.json`
4. `~/.claude/settings.json` compatibility fallback
5. `<project>/.claude/settings.json` compatibility fallback
6. `<project>/.claude/settings.local.json` compatibility fallback
7. Environment overrides

## Tests

```bash
npm test
```
