# Open Clawd

Open Clawd is a Grok-first terminal coding agent with blockchain workflow built in. It keeps the fast local CLI, tools, permissions, MCP, agents, skills, sessions, and checkpoints from the v2 app, then points the default brain at xAI Grok and adds OpenRouter plus Solana perps configuration.

The lobster theme is intentional: sharp claws, hard shells, paper-first trades, and no stale legacy release machinery.

## Monorepo Layout

This repository is an npm workspaces monorepo. The active product surface is `v2/`, with two companion packages and an embedded ESP-IDF toolchain.

| Path | Purpose | Runtime | Version |
| --- | --- | --- | --- |
| `v2/` | Canonical **Open Clawd v2** — Grok-first coding + Solana perps CLI with 25+ tools, MCP, hooks, skills, sessions, and paper-first perps. | Node.js ≥ 18 | 2.0.0 |
| `clawd-code/` | `@solana-clawd/clawd-code` — TypeScript headless multi-mode agent (CODE / TRADE / RESEARCH / IMAGE / VOICE / REPL) with the Cheshire Agent Arena. | Node.js ≥ 18 / tsx | 1.0.0 |
| `clawd-grok/` | `clawd-grok` — Bun-based full Grok implementation with Phoenix DEX perpetuals, Telegram bridge, MCP, LSP, and OpenTUI. | Bun ≥ 1.0 | 1.0.0 |
| `.esp/esp-idf/` | ESP-IDF v5.5 framework checkout for embedded Clawd firmware (BitAxe, Orelane, Solana signer devices). | Python + xtensa toolchain | 5.5 |
| `.esp/tools/` | Cached ESP-IDF Python virtualenv and tooling state. | Python | — |
| `docs/adr/` | Architecture Decision Records. | — | — |
| `src/` | Top-level entry stub that re-exports `v2/src/index.mjs`. | Node.js | — |
| `v2/test/` | Internal test harness for v2 modules. | Node.js | — |

The root `package.json` exposes three bin aliases — `open-clawd`, `clawd`, and `occ` — that all launch `v2/src/index.mjs`. The `occ` alias is kept for compatibility while the package is being renamed.

## Quick Start (v2 — canonical surface)

```bash
cd v2
npm install

export XAI_API_KEY=xai-...
node src/index.mjs "explain this codebase"
```

Or from the monorepo root after one `npm install`:

```bash
npm install
npm start -- "explain this codebase"
```

OpenRouter is supported for any OpenAI-compatible model routed through OpenRouter:

```bash
export OPENROUTER_API_KEY=sk-or-...
node v2/src/index.mjs -m openrouter/x-ai/grok-code-fast-1 "audit the perps config"
```

The primary binary is `clawd`; `occ` remains as a compatibility alias while the package is being renamed.

```bash
npm install -g .
clawd
clawd -p "write a Solana wallet safety checklist"
```

## Quick Start (clawd-code)

```bash
cd clawd-code
npm install
npm run build
node dist/cli.js "build a Jupiter swap bot in TypeScript"
# or
npx tsx src/cli.ts --mode CODE "build a Jupiter swap bot"
```

`clawd-code` runs in six modes (`CODE`, `TRADE`, `RESEARCH`, `IMAGE`, `VOICE`, `REPL`), defaults to paper trading, and ships the Cheshire Agent Arena commands for on-chain identity.

## Quick Start (clawd-grok)

```bash
cd clawd-grok
bun install
bun run dev
```

`clawd-grok` is the full Grok-first implementation with Phoenix DEX perpetuals, Telegram bridge, MCP, LSP, OpenTUI, and OpenClawd payments.

## Monorepo Scripts

| Script | What it does |
| --- | --- |
| `npm install` | Installs all workspaces (v2, clawd-code, clawd-grok) into the shared `node_modules`. |
| `npm start` | Launches the v2 CLI from the root. |
| `npm run clawd` | Same as `npm start` — the canonical binary. |
| `npm run v2` | Invokes v2 directly without the root entry stub. |
| `npm test` | Runs the v2 test harness. |
| `npm run v2:test` | Same as `npm test`, scoped to v2. |
| `npm run clawd-code:build` | Builds the TypeScript clawd-code package. |
| `npm run clawd-code:dev` | Runs clawd-code in dev mode via `tsx`. |
| `npm run clawd-grok:dev` | Runs clawd-grok in dev mode via `bun`. |
| `npm run clawd-grok:build` | Builds clawd-grok with TypeScript. |
| `npm run clawd-grok:test` | Runs the vitest suite for clawd-grok. |
| `npm run doctor` | Runs `/doctor` against the v2 CLI. |
| `npm run version` | Prints the v2 version string. |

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
| `DFLOW_API_KEY` | DFlow Trading API key for production rate limits and gated streams. |
| `DFLOW_TRADE_API_URL` | Optional DFlow REST override. Defaults to prod when `DFLOW_API_KEY` is set, otherwise dev. |
| `DFLOW_TRADE_API_WS_URL` | Optional DFlow WebSocket override. Defaults to prod when `DFLOW_API_KEY` is set, otherwise dev. |
| `DFLOW_WALLET_ADDRESS` | Optional wallet public key for unsigned DFlow order transaction builds. |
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

## DFlow Spot

Open Clawd also includes `DFlowSpot`, `/dflow`, and `/spot` for DFlow spot trading, market-data streams, priority fees, token metadata, and venue discovery:

```text
/dflow
/spot swap 1 SOL to USDC
DFlowSpot action=quote text="swap 1 SOL to USDC"
DFlowSpot action=order inputSymbol=SOL outputSymbol=USDC amount=1 userPublicKey=<wallet>
DFlowSpot action=streamInfo inputSymbol=SOL outputSymbol=USDC
DFlowSpot action=priorityFees
DFlowSpot action=tokensWithDecimals
DFlowSpot action=venues
```

`DFlowSpot` uses DFlow `/order` for quote-only requests and unsigned/signable transaction builds, with `DFLOW_API_KEY` sent as `x-api-key` when configured. It does not store keys, sign transactions, or broadcast orders. Stream helpers return subscription payloads for `/quote-stream`, `/book-stream`, and `/priority-fees/stream`.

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
| `/dflow` | Show DFlow spot, priority fee, venue, token, and stream capabilities. |
| `/spot` | Show DFlow spot quote/build workflow and parse natural-language spot trades. |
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

## Companion Packages

### clawd-code

`clawd-code/` is the TypeScript headless multi-mode agent. It uses a single 25+ tool registry, runs in CODE / TRADE / RESEARCH / IMAGE / VOICE / REPL modes, and ships Cheshire Agent Arena commands for on-chain identity. See [`clawd-code/CLAWD.md`](./clawd-code/CLAWD.md) for the harness layer and [`clawd-code/clawd-plugin/`](./clawd-code/clawd-plugin/) for skills.

### clawd-grok

`clawd-grok/` is the Bun-based full Grok implementation: Phoenix DEX perpetuals, Telegram bridge, MCP, LSP, OpenTUI, and OpenClawd payments. See [`clawd-grok/AGENTS.md`](./clawd-grok/AGENTS.md) and [`clawd-grok/README.md`](./clawd-grok/README.md).

## Embedded Firmware

`.esp/esp-idf/` and `.esp/tools/` carry the ESP-IDF v5.5 toolchain used to build Clawd embedded firmware (BitAxe/Orelane miner overlays and Solana signer devices). They are not built by the monorepo; use the standard `idf.py` flow from the ESP-IDF toolchain.

## Documentation

- [`v2/README.md`](./v2/README.md) — Open Clawd v2 technical guide
- [`v2/src/index.mjs`](./v2/src/index.mjs) — v2 entry point
- [`clawd-code/CLAWD.md`](./clawd-code/CLAWD.md) — Clawd Code harness layer
- [`clawd-code/README.md`](./clawd-code/README.md) — clawd-code overview
- [`clawd-grok/AGENTS.md`](./clawd-grok/AGENTS.md) — clawd-grok agent instructions
- [`clawd-grok/README.md`](./clawd-grok/README.md) — clawd-grok overview
- [`docs/adr/ADR-001-open-clawd-v2.md`](./docs/adr/ADR-001-open-clawd-v2.md) — v2 direction ADR

## Safety

Open Clawd ships the `/perps` workflow as analysis and paper-trading scaffolding. Treat live Solana trading as irreversible financial execution: keep private keys out of prompts, require explicit confirmation, test on paper mode first, and do not risk funds you cannot afford to lose.

## Tests

```bash
npm test                # v2 internal test harness
npm run clawd-grok:test # clawd-grok vitest suite
```

## Project Layout (v2 internals)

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
  blockchain/    read-only Solana / Jupiter / DFlow integrations
  xai/           xAI search, image, video, and voice integrations
  telemetry/     local telemetry stub
```
