# Open Clawd

Open Clawd is a Grok-first terminal coding agent with blockchain workflow built in. It keeps the fast local CLI, tools, permissions, MCP, agents, skills, sessions, and checkpoints from the v2 app, then points the default brain at xAI Grok and adds OpenRouter plus Solana perps configuration.

The lobster theme is intentional: sharp claws, hard shells, paper-first trades, and no stale legacy release machinery.

## Quick Start

```bash
cd v2
npm install

export XAI_API_KEY=xai-...
node src/index.mjs "explain this codebase"
```

OpenRouter is supported for any OpenAI-compatible model routed through OpenRouter:

```bash
export OPENROUTER_API_KEY=sk-or-...
node src/index.mjs -m openrouter/x-ai/grok-code-fast-1 "audit the perps config"
```

The primary binary is `clawd`; `occ` remains as a compatibility alias while the package is being renamed.

```bash
npm install -g .
clawd
clawd -p "write a Solana wallet safety checklist"
```

## Required Keys

Open Clawd prefers these environment variables:

| Variable | Purpose |
| --- | --- |
| `XAI_API_KEY` | xAI Grok API key. `GROK_API_KEY` is also accepted. |
| `XAI_IMAGE_MODEL` | xAI image model. Defaults to `grok-imagine-image-quality`. |
| `XAI_VIDEO_MODEL` | xAI video model. Defaults to `grok-imagine-video`. |
| `XAI_VOICE_MODEL` | xAI realtime voice model. Defaults to `grok-voice-latest`. |
| `XAI_TTS_VOICE` | Default xAI text-to-speech voice id. Defaults to `eve`. |
| `OPENROUTER_API_KEY` | OpenRouter key for `openrouter/*` models. |
| `SOLANA_RPC_URL` | Solana RPC endpoint. Defaults to public mainnet RPC. |
| `HELIUS_API_KEY` | Helius key for Solana RPC and DAS methods. |
| `HELIUS_RPC_URL` | Helius RPC URL. Overrides the URL derived from `HELIUS_API_KEY`. |
| `BIRDEYE_API_KEY` | Birdeye key for Solana trending, search, token price, and wallet portfolio data. |
| `JUPITER_API_KEY` | Jupiter key for swap quotes and unsigned transaction builds. |
| `JUPITER_WALLET_ADDRESS` | Optional wallet public key for unsigned Jupiter transaction builds. |
| `SOLANA_WALLET_ADDRESS` | Optional read-only wallet address for portfolio and trader-state lookups. |
| `PHOENIX_API_URL` | Phoenix perps API endpoint. Defaults to `https://perp-api.phoenix.trade`. |
| `PHOENIX_WS_URL` | Phoenix perps WebSocket endpoint. Defaults to `wss://perp-api.phoenix.trade/v1/ws`. |
| `OPEN_CLAWD_PERPS_MODE` | `paper` by default. Use live trading only after adding real execution tools and explicit confirmations. |

Compatibility providers still work with `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY`, and `GEMINI_API_KEY`.

## Grok Models

Open Clawd defaults to `grok-4.3`.

Useful model examples:

```bash
clawd -m grok-4.3 "review the agent loop"
clawd -m grok-4.20-non-reasoning "summarize changed files"
clawd -m grok-3-mini "quick risk check"
clawd -m openrouter/x-ai/grok-code-fast-1 "inspect the MCP client"
```

## Solana Data

Open Clawd includes a read-only `SolanaData` tool that combines:

| Source | Capabilities |
| --- | --- |
| Helius | JSON-RPC plus DAS methods such as `getAsset`, `getAssetsByOwner`, `searchAssets`, `getTokenAccounts`, and `getSignaturesForAsset`. |
| Birdeye | Trending tokens, token search, token price, and wallet token portfolio. |
| Phoenix | Perps markets, market detail, exchange snapshot, candles, trader state/PnL, and WebSocket subscription templates. |

The tool blocks transaction-submission RPC methods such as `sendTransaction` and `requestAirdrop`. It does not sign, build, or place live trades.

Useful examples:

```text
SolanaData action=status
SolanaData action=dashboard symbol=SOL wallet=<address>
SolanaData action=heliusRpc method=getSlot params=[]
SolanaData action=heliusDas method=getAssetsByOwner params={ ownerAddress: "<address>" }
SolanaData action=birdeyeTrending limit=20
SolanaData action=birdeyeSearch query=JUP
SolanaData action=birdeyeWalletPortfolio wallet=<address>
SolanaData action=phoenixCandles symbol=SOL timeframe=1m limit=100
SolanaData action=phoenixWsInfo symbol=SOL timeframe=1m
```

`/solana` shows the configured Helius, Birdeye, Phoenix, and wallet data surface without printing secrets.

## Jupiter Swaps

Open Clawd includes a guarded `JupiterSwap` tool and `/swap` command for natural-language swap previews:

```text
/swap swap 1 SOL to USDC
JupiterSwap action=preview text="swap 1 SOL to USDC"
JupiterSwap action=quote inputSymbol=SOL outputSymbol=USDC amount=1 slippageBps=50
JupiterSwap action=build inputSymbol=SOL outputSymbol=USDC amount=1 userPublicKey=<wallet>
JupiterSwap action=preview text="swap 25 USDC to JUP" useAi=true
```

`JupiterSwap` uses the Jupiter `/swap/v1/quote` and `/swap/v1/swap` flow with `x-api-key`. It returns quotes and unsigned transactions only. It does not store keys, sign transactions, or broadcast swaps. To sign an unsigned transaction after review, use the Jupiter CLI flow:

```bash
jup sign --tx <base64-transaction>
```

Natural-language parsing runs locally for simple requests such as `swap 1 SOL to USDC`. When `useAi=true` and `XAI_API_KEY` is set, xAI is used only to convert the phrase into explicit swap fields before previewing.

## xAI Capabilities

Open Clawd includes `XaiCapabilities` plus `/xai` and `/voice` for xAI search, media, and voice workflows:

```text
/xai
/voice
XaiCapabilities action=webSearch prompt="latest xAI API news" enableImageSearch=true
XaiCapabilities action=xSearch prompt="what are people saying about Solana?" allowedXHandles=elonmusk
XaiCapabilities action=imageGenerate prompt="a Solana trading terminal in neon" aspectRatio=16:9
XaiCapabilities action=imageEdit prompt="make this a pencil sketch" imageUrl=<url>
XaiCapabilities action=videoGenerate prompt="a rocket launching from Mars" duration=10
XaiCapabilities action=imageToVideo prompt="animate this scene" imageUrl=<url> duration=6
XaiCapabilities action=videoEdit prompt="add sunglasses" videoUrl=<mp4-url>
XaiCapabilities action=videoExtend prompt="continue the pan" videoUrl=<mp4-url> duration=5
XaiCapabilities action=videoStatus requestId=<request_id>
XaiCapabilities action=voiceEphemeralToken seconds=300
XaiCapabilities action=tts text="Hello from Open Clawd" outputPath=voice.mp3
XaiCapabilities action=stt url=<audio-url>
```

Voice browser and mobile clients must use ephemeral tokens from `voiceEphemeralToken`; do not put `XAI_API_KEY` in client-side code. Video actions return a `request_id`; poll with `videoStatus`.

## Perps Command

`/perps` shows the current Solana/Phoenix configuration, read-only data tool examples, and paper-trading prompt templates.

```text
/perps
```

The command does not place trades. It is a configuration and workflow entrypoint for paper-first perps analysis:

```text
analyze SOL-PERP funding, orderbook depth, and 4h momentum
build a paper grid strategy for SOL-PERP with risk limits
summarize current positions and margin assumptions
```

## CLI

```bash
clawd [options] [prompt]

Options:
  -m, --model <model>          Model to use
  -p, --print <prompt>         Non-interactive mode
  --permission-mode <mode>     default, auto, plan, acceptEdits, bypassPermissions, dontAsk
  --system-prompt <text>       Override system prompt
  --add-dir <path>             Additional instruction directory
  --max-turns <n>              Maximum conversation turns
  --allowedTools <tools>       Comma-separated allowed tools
  --disallowedTools <tools>    Comma-separated denied tools
  --output-format <fmt>        text, json, stream-json
  -v, --verbose                Verbose output
  -d, --debug                  Debug mode
```

## Slash Commands

Important commands:

| Command | Purpose |
| --- | --- |
| `/help` | Show commands. |
| `/model <name>` | Switch model. |
| `/fast` | Toggle `grok-4.20-non-reasoning`. |
| `/doctor` | Check keys, provider, Solana, Phoenix, MCP, and local state. |
| `/perps` | Show Solana perps configuration and paper prompts. |
| `/solana` | Show Helius, Birdeye, Phoenix, and wallet data capabilities. |
| `/swap` | Show Jupiter quote/build workflow and parse natural-language swaps. |
| `/xai` | Show xAI search, image, video, and voice capabilities. |
| `/voice` | Show xAI voice, ephemeral token, TTS, and STT workflow. |
| `/tools` | List tools. |
| `/permissions` | Show permission mode. |
| `/agents` | List agents. |
| `/skills` | List skills. |
| `/config` | Show non-secret configuration. |

## Config

Open Clawd reads `.clawd/settings.json` first and keeps `.claude/settings.json` as a compatibility fallback.

```json
{
  "model": "grok-4.3",
  "permissions": {
    "defaultMode": "auto"
  },
  "perps": {
    "mode": "paper",
    "rpcUrl": "https://api.mainnet-beta.solana.com",
    "heliusRpcUrl": "",
    "birdeyeBaseUrl": "https://public-api.birdeye.so",
    "jupiterBaseUrl": "https://api.jup.ag",
    "jupiterDefaultSlippageBps": 50,
    "phoenixApiUrl": "https://perp-api.phoenix.trade",
    "phoenixWsUrl": "wss://perp-api.phoenix.trade/v1/ws"
  }
}
```

## Safety

Open Clawd ships the `/perps` workflow as analysis and paper-trading scaffolding. Treat live Solana trading as irreversible financial execution: keep private keys out of prompts, require explicit confirmation, test on paper mode first, and do not risk funds you cannot afford to lose.

## Project Layout

```text
v2/src/
  agents/        custom agent loading
  auth/          OAuth compatibility
  config/        CLI, settings, env schema
  core/          agent loop, providers, sessions, cache, scheduler
  hooks/         tool lifecycle hooks
  mcp/           MCP client and transports
  permissions/   sandbox and permission checks
  plugins/       plugin loader
  skills/        skill loader and runner
  tools/         built-in tools
  ui/            REPL, Ink UI, slash commands
```

## Tests

```bash
cd v2
npm test
```
