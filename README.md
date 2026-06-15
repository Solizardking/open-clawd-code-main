# Open Clawd

Open Clawd is a monorepo for three related CLI/runtime stacks plus MCP and plugin assets. The repo now has one canonical top-level entrypoint:

- `src/index.mjs` -> `v3/src/index.mjs`
- `v3` is the root orchestrator
- `v2` remains the full agent-loop/TUI runtime
- `clawd-code` remains the TypeScript multi-mode legacy CLI
- `clawd-grok` remains the Bun/OpenTUI Grok runtime
- `mcp-server` exposes the Pump MCP surface

## Canonical layout

| Path | Role | Status |
| --- | --- | --- |
| `v3/` | Unified root CLI for code, trade, research, image, and voice modes | Canonical root runtime |
| `v2/` | Mature agent loop, tools, MCP client, permissions, Ink UI | Legacy but still used by `v3` for interactive fallback |
| `clawd-code/` | TypeScript CLI with wallet, arena, provider, and mode commands | Delegated runtime |
| `clawd-grok/` | Bun-based Grok runtime with OpenTUI, sessions, telegram, storage | Delegated runtime |
| `mcp-server/` | Pump SDK MCP server | Delegated runtime |
| `core-ai/` | Helius skills, plugin bundles, MCP, and support assets | Shared assets/tooling |

## How the pieces communicate

The integration model is explicit now:

1. `clawd` at the repo root launches `v3`.
2. `v3` handles the common modes directly: `code`, `trade`, `research`, `image`, `voice`, `repl`.
3. `v3` delegates to package-specific runtimes when you need them:
   - `clawd legacy ...` -> `clawd-code`
   - `clawd grok ...` -> `clawd-grok`
   - `clawd mcp ...` -> `mcp-server`
4. When no explicit mode/prompt is provided, `v3` can fall back to `v2` for the older interactive agent loop.
5. Environment is shared through `.env`, `~/.clawd/.env`, and `~/.clawd-code/.env`, with `v3` loading all of them.

This gives the repo one top-level control plane without pretending all internals were fully merged.

## Commands

### Root

```bash
npm install
npm run v3
npm run v2
npm run clawd-code:build
npm run clawd-grok:build
npm run mcp-server:build
```

### Canonical `clawd` usage

```bash
node src/index.mjs code "Build a Jupiter swap bot"
node src/index.mjs trade "funding rate on SOL perps"
node src/index.mjs research --agents 16 "compare Solana perp venues"
node src/index.mjs verify
node src/index.mjs gallery
```

### Delegated runtimes

```bash
node src/index.mjs legacy code "Review this TypeScript"
node src/index.mjs grok --prompt "show me SOL perps orderbook depth"
node src/index.mjs mcp --http
```

`clawd mcp` currently has one runtime constraint in this repo: the installed MCP SDK path is not compatible with `node v25.x`. Use Node `18.x` through `22.x` when starting `mcp-server`.

## Environment

Common variables used across the repo:

- `XAI_API_KEY` or `GROK_API_KEY`
- `ANTHROPIC_API_KEY`
- `DEEPSEEK_API_KEY`
- `OPENROUTER_API_KEY`
- `OPENAI_API_KEY`
- `HELIUS_API_KEY`
- `SOLANA_RPC_URL`
- `LIVE_TRADING`
- `OPERATOR_CONFIRMED`
- `CLAWD_PROVIDER`
- `CLAWD_MODEL`
- `CLAWD_STREAM`

Recommended config files:

- `~/.clawd/.env` for root and `v3`
- `~/.clawd-code/.env` for `clawd-code`
- local project `.env` for repo-specific overrides

`clawd-code` now reads both `~/.clawd/.env` and `~/.clawd-code/.env`, so the
standalone CLI and the root `clawd` launcher can share provider keys and RPC
configuration without duplicating every setting.

## Scripts

Root `package.json` exposes the current orchestration scripts:

- `npm run start` -> root `v3`
- `npm run v3` -> direct `v3`
- `npm run v2` -> legacy `v2`
- `npm run clawd-code:start`
- `npm run clawd-grok:start`
- `npm run mcp-server:start`
- `npm run test` -> current `v2` harness

## What is still separate

This repo is coordinated, not fully consolidated:

- `v3` does not replace the entire `v2` agent architecture yet.
- `clawd-code` and `clawd-grok` still own their own package manifests and runtime assumptions.
- `core-ai` and `mcp-server` are support systems, not automatic dependencies of every mode.

That separation is now documented instead of hidden.

## Verification

Useful checks from the repo root:

```bash
node src/index.mjs --help
node src/index.mjs verify
node src/index.mjs legacy --help
node src/index.mjs grok --help
node src/index.mjs mcp --help
```

Build checks:

```bash
npm run clawd-code:build
npm run mcp-server:build
cd clawd-grok && bun run typecheck
```
