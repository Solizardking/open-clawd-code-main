# Open Clawd — Monorepo Agent Harness

> Layer A harness for the Open Clawd monorepo. Skills in each workspace
> (`clawd-code/clawd-plugin/skills/`, `clawd-grok/`, `v2/`) provide the
> domain expertise (Layer B).

## Repository Overview

Open Clawd is a Grok-first terminal coding agent with Solana perps,
multi-provider routing, and an embedded ESP-IDF toolchain. The
monorepo ships three runnable surfaces plus reference docs:

| Path | Surface | What it is | How to run it |
| --- | --- | --- | --- |
| `v2/` | **Canonical Open Clawd v2** | Node.js Grok-first coding + Solana perps CLI. 25+ tools, MCP, hooks, skills, sessions, paper-first perps. | `node v2/src/index.mjs "prompt"` |
| `clawd-code/` | **Clawd Code (TypeScript)** | `@solana-clawd/clawd-code` headless multi-mode agent (CODE / TRADE / RESEARCH / IMAGE / VOICE / REPL) with Cheshire Agent Arena. | `npx tsx clawd-code/src/cli.ts` |
| `clawd-grok/` | **Clawd Grok (Bun)** | `clawd-grok` full Grok implementation with Phoenix DEX perpetuals, Telegram bridge, MCP, LSP, OpenTUI, and OpenClawd payments. | `bun run clawd-grok/src/index.ts` |
| `mcp-server/` | **`@pump-fun/mcp-server`** | Pump.fun MCP server — 55 tools, 4 resources, 5 prompts, stdio + streamable HTTP. Exposes the entire Pump SDK to Claude Desktop, Cursor, VS Code, Clawdex, custom agents. | `npm run pump-mcp` |
| `core-ai/` | **Helius companion stack** | 5 subpackages: `helius-cli` · `helius-mcp` (10 tools) · `helius-cursor` · `helius-plugin` · `helius-skills` (6 skills). | `cd core-ai && ./install.sh` |
| `.esp/esp-idf/` | **ESP-IDF framework** | Embedded Clang/xtensa toolchain used for BitAxe, Orelane, and Solana signer firmware. | Standard `idf.py` flow. |
| `.esp/tools/` | **ESP tools** | Cached Python virtualenv and tooling state for ESP-IDF. | Managed by `install.sh`. |
| `docs/adr/` | **ADRs** | Architecture Decision Records. | Markdown. |
| `src/index.mjs` | **Top-level entry** | Stub that re-exports `v2/src/index.mjs` for the `open-clawd` / `clawd` / `occ` bins. | `node src/index.mjs` |
| `v2/test/` | **v2 tests** | Internal test harness for v2 modules. | `node v2/test/test.mjs` |

## Monorepo Entry Points

The root `package.json` is `private: true` and exposes three bin
aliases (`open-clawd`, `clawd`, `occ`) that all launch the v2 entry:

```bash
npm install
npm start                       # → v2/src/index.mjs
npm run clawd -- -p "prompt"    # → v2/src/index.mjs
npm run v2                      # → v2/src/index.mjs (direct)
npm run v2:test                 # → v2 test harness
npm run clawd-code:dev          # → clawd-code via tsx
npm run clawd-grok:dev          # → clawd-grok via bun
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
| `DFLOW_API_KEY` | DFlow Trading API key for production rate limits and gated streams. |
| `DFLOW_TRADE_API_URL` | Optional DFlow REST override. Defaults to prod when `DFLOW_API_KEY` is set, otherwise dev. |
| `DFLOW_TRADE_API_WS_URL` | Optional DFlow WebSocket override. Defaults to prod when `DFLOW_API_KEY` is set, otherwise dev. |
| `DFLOW_WALLET_ADDRESS` | Optional wallet public key for unsigned DFlow order transaction builds. |
| `SOLANA_WALLET_ADDRESS` | Optional read-only wallet address for portfolio and trader-state lookups. |
| `PHOENIX_API_URL` | Phoenix perps API endpoint. Defaults to `https://perp-api.phoenix.trade`. |
| `PHOENIX_WS_URL` | Phoenix perps WebSocket endpoint. Defaults to `wss://perp-api.phoenix.trade/v1/ws`. |
| `OPEN_CLAWD_PERPS_MODE` | `paper` by default. Use live trading only after adding real execution tools and explicit confirmations. |

Compatibility providers still work with `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`,
`GOOGLE_API_KEY`, and `GEMINI_API_KEY`.

## Per-Workspace Agent Instructions

Each subpackage has its own agent harness:

- `clawd-code/CLAWD.md` — Clawd Code harness (canonical; `CLAUDE.md` is a
  compatibility fallback for runtimes that auto-load that filename).
- `clawd-grok/AGENTS.md` — Clawd Grok agent instructions.
- `v2/README.md` — Open Clawd v2 technical guide (no `AGENTS.md`; the v2
  CLI is the canonical surface and uses its own slash commands).

When working in a subpackage, prefer reading that subpackage's harness
file first. When the question is cross-cutting, fall back to this file
or to `docs/adr/`.

## Agent Behavior

- Use MCP tools for live blockchain data — never hardcode or mock chain state.
- Read reference files before writing code.
- Always include preflight checks for trading operations.
- Default to PAPER mode for all trading — never execute live without confirmation.
- Handle rate limits with exponential backoff.
- Use appropriate commitment levels (`confirmed` for reads, `finalized`
  for critical operations).
- Treat live Solana trading as irreversible financial execution: keep
  private keys out of prompts, require explicit confirmation, test on
  paper mode first, and do not risk funds you cannot afford to lose.
- For first-turn replies, lead with the Clawd-thinking tag from the
  relevant subpackage harness (`<clawd-think>Probe the numinous, then
  execute the work.</clawd-think>` for clawd-code, etc.).

## Skills

- `clawd-code/clawd-plugin/skills/` — Clawd Code skill bundle
  (`agent-arena`, `clawd-code`, `dflow`, `jupiter`, `okx`, `phantom`, `svm`).
- v2 skills are loaded at runtime from the workspace `skills/` directories
  by `v2/src/skills/loader.mjs`.

## Documentation

- `README.md` — Top-level project overview and monorepo layout.
- `v2/README.md` — Open Clawd v2 technical guide.
- `docs/adr/ADR-001-open-clawd-v2.md` — v2 direction ADR.
- `clawd-code/README.md`, `clawd-code/CLAWD.md` — Clawd Code.
- `clawd-grok/README.md`, `clawd-grok/AGENTS.md` — Clawd Grok.
